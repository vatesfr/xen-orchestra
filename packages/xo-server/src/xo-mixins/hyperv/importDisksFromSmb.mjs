import { win32 } from 'node:path'
import { Task } from '@xen-orchestra/mixins/Tasks.mjs'
import { QCOW2_CLUSTER_SIZE, VDI_FORMAT_QCOW2, VDI_FORMAT_VHD, VHD_BLOCK_SIZE, VHD_MAX_SIZE } from '@xen-orchestra/xapi'
import { ReadAhead } from '@xen-orchestra/disk-transform'
import { toVhdStream } from 'vhd-lib/disk-consumer/index.mjs'
import { createLogger } from '@xen-orchestra/log'
import { toQcow2Stream } from '@xen-orchestra/qcow2'
import { TaskProgressHandler } from '@xen-orchestra/backups/_runners/_vmRunners/_TaskProgressHandler.mjs'
import {
  diskIsAlreadyImported,
  findPreviouslyImportedIndex,
  toUserdevice,
  VDI_DISK_PATH_KEY,
} from '../vmware/_diskIdentity.mjs'
import { runDiskImports } from '../vmware/_runDiskImports.mjs'
import { openVhdx } from './_openVhdx.mjs'

const { warn } = createLogger('xo:mixins:hyperv:disks')

// what the files are read by, whatever the format of the VDI: the block size of a VHD, the qcow2 stream splits
// it into its clusters
const READ_BLOCK_SIZE = VHD_BLOCK_SIZE

/**
 * Imports what a pass reads of a disk: the whole chain into a new VDI, or what the files newer than the one a
 * previous pass read hold into the VDI of that pass.
 *
 * @param {object} params
 * @param {ReadonlyArray<import('./_plan.mjs').ChainFile>} params.chain - base file first, the last one is read
 * @param {(windowsPath: string) => import('./_smbMounts.mjs').MountedFile} params.getFile
 * @param {string} params.key - key of the disk in the source VM
 * @param {object} params.sr
 * @param {number} params.position - of the disk in the VM
 * @param {object} params.vm - the XAPI VM
 * @param {ReadonlyArray<import('./_plan.mjs').ChainFile>} params.vmDisks - the files of every chain the pass imports
 * @param {string} params.vmId - id of the source VM
 */
async function importDiskChain({ chain, getFile, key, sr, position, vm, vmDisks, vmId }) {
  if (chain.length === 0) {
    Task.info('Empty chain')
    return
  }
  const xapi = vm.$xapi
  const existingVdis = await xapi.getRecords('VDI', await vm.$getDisks())

  const start = Date.now()
  const { capacity, diskPath, isAttached, label } = chain[chain.length - 1]
  let format
  let blockSize
  if (capacity > VHD_MAX_SIZE) {
    format = VDI_FORMAT_QCOW2
    blockSize = QCOW2_CLUSTER_SIZE
  } else {
    format = VDI_FORMAT_VHD
    blockSize = VHD_BLOCK_SIZE
  }

  Task.info(`Importing disk in ${format} format, with block of ${blockSize} bytes`)

  const previouslyImportedIndex = findPreviouslyImportedIndex(existingVdis, chain, vmDisks)
  if (previouslyImportedIndex === chain.length - 1) {
    if (isAttached) {
      // A file frozen by a checkpoint is what it was when it has been read. The attached one is not: it
      // changes in place whenever the source runs, and nothing in it tells so. A VDI is only found marked
      // with it when a run did not complete: within a run, a disk is not looked up again once its last
      // file is imported, and a failed pass puts the marks of the frozen files back
      const vdi = diskIsAlreadyImported(existingVdis, chain[previouslyImportedIndex], vmDisks)
      /** @type {Error & { code?: string }} */
      const error = new Error(
        `the previous import of VM ${vm.uuid} cannot be resumed: its VDI ${vdi.uuid} was imported up to ${diskPath}, the file the disk ${key} of the source is attached to, by a run which did not complete. The source may have been written since, which cannot be told. Delete the VM ${vm.uuid}, then run the import again to import it in full`
      )
      error.code = 'UNRESUMABLE_DISKS'
      Object.assign(error, {
        vmId,
        vmUuid: vm.uuid,
        disks: [{ node: key, vdiUuid: vdi.uuid, importedDiskPath: diskPath }],
      })
      throw error
    }
    Task.info(`Nothing to import in this chain, ${diskPath} has already been imported`)
    return
  }
  let existingVdi
  let baseDiskPath
  // every file of the chain when nothing of it has been imported
  let newerFileCount
  if (previouslyImportedIndex !== -1) {
    const baseFile = chain[previouslyImportedIndex]
    existingVdi = diskIsAlreadyImported(existingVdis, baseFile, vmDisks)
    Task.info(`found a previous import`, { vdiRef: existingVdi.$ref })

    // The file a previous pass read is found by its path, like the VMware import does, and never by its
    // DataWriteGuid: the .avhdx of a checkpoint keeps the one of its parent whatever a running VM writes into
    // it, and a merge gives its destination the one of the merged file (both measured on Windows Server 2022).
    // A checkpoint deleted or replaced between two runs is caught before, on the VM: it is only resumed when
    // the current checkpoint of the source is still the one of the previous run
    baseDiskPath = baseFile.diskPath
    newerFileCount = chain.length - 1 - previouslyImportedIndex
  } else {
    Task.info(`no reference disk found, fall back a full import`)
  }

  let source
  try {
    source = await openVhdx({ ...getFile(diskPath), blockSize: READ_BLOCK_SIZE, newerFileCount })
  } catch (cause) {
    if (cause.code !== 'VHDX_BASE_NOT_FOUND') {
      throw cause
    }
    // not a matter of resuming: the files on the share are not the chain the host has just listed
    /** @type {Error & { code?: string }} */
    const error = new Error(
      `the disk ${key} cannot be imported: ${diskPath} does not have the ${newerFileCount} files the host lists between it and ${baseDiskPath}`,
      { cause }
    )
    error.code = 'HYPERV_UNEXPECTED_CHAIN'
    Object.assign(error, { vmId, disk: key, diskPath, baseDiskPath, chainPaths: chain.map(file => file.diskPath) })
    throw error
  }
  // concurrent reads: measured over SMB from equal (a file read in sequence) to 13% faster (a chain of five files)
  const disk = new ReadAhead(source)

  // the VDI created by this run: the marks are only written once its content is complete, so
  // on a failure it cannot be resumed from and would only take the space of the disk on the SR
  let createdVdiRef
  let stream
  try {
    const signal = Task.abortSignal
    if (!existingVdi) {
      Task.info(`create a new VDI for ${diskPath}`)
      const alignedSize = Math.ceil(capacity / blockSize) * blockSize
      const delta = alignedSize - capacity
      if (delta > 0) {
        Task.info(`aligning disk size from ${capacity} to ${alignedSize} (adding ${delta} bytes at the end)`)
      }

      const vdiRef = await sr.$xapi.VDI_create({
        name_description: label,
        // the base file is the one the user named
        name_label: '[Hyper-V] ' + win32.parse(chain[0].diskPath).name,
        SR: sr.$ref,
        virtual_size: alignedSize,
      })
      createdVdiRef = vdiRef
      existingVdi = sr.$xapi.getObject(vdiRef, undefined) ?? (await sr.$xapi.waitObject(vdiRef))

      await sr.$xapi.VBD_create({
        VDI: vdiRef,
        VM: vm.$ref,
        device: `xvd${String.fromCharCode('a'.charCodeAt(0) + position)}`,
        userdevice: toUserdevice(position),
      })
      Task.info(`vbd created `, diskPath)
    }

    let transferedBytes = 0
    if (baseDiskPath !== undefined && disk.getBlockIndexes().length === 0) {
      // e.g. a data disk left untouched since the checkpoint: the VDI already holds the content of this file
      Task.info(`no block changed since ${baseDiskPath}, nothing to transfer for ${diskPath}`)
    } else {
      signal?.throwIfAborted()
      disk.addProgressHandler(new TaskProgressHandler())
      stream = format === VDI_FORMAT_QCOW2 ? await toQcow2Stream(disk, { signal }) : await toVhdStream(disk, { signal })
      Task.info(`got source stream for ${diskPath}`)
      // the signal cuts the upload too: the stream only sees the abort when XAPI pulls its next block
      await existingVdi.$importContent(stream, { format, signal })
      // bytes read from the source
      transferedBytes = disk.getNbGeneratedBlock() * disk.getBlockSize()
      const transfered = Math.round(transferedBytes / 1024 / 1024)

      Task.info(`import of ${diskPath} content done`, { diskPath, sourceVmId: vmId })
      const duration = Math.round((Date.now() - start) / 1000)
      const speed = Math.round(transfered / duration)
      await sr.$xapi.setField(
        'VDI',
        existingVdi.$ref,
        'name_description',
        `${existingVdi.name_description} 
     ${transfered} MB in ${duration} s (${speed}MB/s) from  ${baseDiskPath === undefined ? 'base' : 'checkpoint'}`
      )
    }
    // the name of the key is a legacy constraint: it is the one of the VMware import, which the XO 6 front reads
    await sr.$xapi.setFieldEntries('VDI', existingVdi.$ref, 'other_config', { [VDI_DISK_PATH_KEY]: diskPath })
    // the progress follows the blocks read, a disk without any block to read never moves it
    Task.set('progress', 100)
    // same shape as the backup writers: becomes the result of the task
    return { size: transferedBytes }
  } catch (err) {
    stream?.destroy(err)
    if (createdVdiRef !== undefined) {
      // the VM is halted, its start is blocked: the VBD is not attached and goes with the VDI
      await sr.$xapi.VDI_destroy(createdVdiRef).catch(error => {
        warn('failed to destroy the VDI of a failed import', { error, diskPath, vdiRef: createdVdiRef, vmId })
      })
    }
    Task.warning(err)
    throw err
  } finally {
    // already done when the stream has been read to its end
    await disk.close().catch(error => warn('error while closing the source disk', { error, diskPath, vmId }))
  }
}

/**
 * Imports a pass of every disk of the VM, the disks going together.
 *
 * `srsByKey` overrides `sr` for some disks. A disk already imported stays where it is
 *
 * @param {object} params
 * @param {Record<string, ReadonlyArray<import('./_plan.mjs').ChainFile>>} params.chainsByKey - what the pass reads
 * @param {(windowsPath: string) => import('./_smbMounts.mjs').MountedFile} params.getFile
 * @param {object} params.sr
 * @param {Record<string, object>} [params.srsByKey]
 * @param {object} params.vm - the XAPI VM
 * @param {string} params.vmId - id of the source VM
 */
export function importDisksFromSmb({ chainsByKey, getFile, sr, srsByKey = {}, vm, vmId }) {
  const vmDisks = Object.values(chainsByKey).flat()

  // each disk runs in its own task, whose signal `importDiskChain` already follows: a disk aborted
  // because another one failed has its VDI destroyed by the catch of `importDiskChain`
  return runDiskImports(
    Object.entries(chainsByKey).map(([key, chain], position) => ({
      node: key,
      task: new Task({ properties: { name: `Import of disks ${key}` } }),
      run: () => importDiskChain({ chain, getFile, key, position, sr: srsByKey[key] ?? sr, vm, vmDisks, vmId }),
    }))
  )
}
