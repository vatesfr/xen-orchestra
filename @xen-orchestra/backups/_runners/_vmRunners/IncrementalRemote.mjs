import { createLogger } from '@xen-orchestra/log'

import { asyncEach } from '@vates/async-each'
import assert from 'node:assert'

import { AbstractRemote } from './_AbstractRemote.mjs'
import { forkDeltaExport } from './_forkDeltaExport.mjs'
import { IncrementalRemoteWriter } from '../_writers/IncrementalRemoteWriter.mjs'
import { Disposable } from 'promise-toolbox'
import { openDisposableDisk } from '@xen-orchestra/backup-archive/disks'
import { getVmBackupDir } from '../../_getVmBackupDir.mjs'
import { SynchronizedDisk, ThrottledDisk } from '@xen-orchestra/disk-transform'
import { AggregatedIncrementalRemoteWriter } from '../_writers/AggregatedIncrementalRemoteWriter.mjs'
import { Task } from '@vates/task'
import { TaskProgressHandler } from './_TaskProgressHandler.mjs'
import { meterDisk } from '../../_SourceReadTask.mjs'

const { warn } = createLogger('xo:backups:Incrementalremote')
class IncrementalRemoteVmBackupRunner extends AbstractRemote {
  _getRemoteWriters() {
    return [IncrementalRemoteWriter, AggregatedIncrementalRemoteWriter]
  }

  // we'll transfer the full list if at least one backup should be transferred
  // to ensure we don't cut the delta chain
  _filterTransferList(transferList) {
    if (transferList.some(vmBackupMetadata => this._filterPredicate(vmBackupMetadata))) {
      return transferList
    }
    return []
  }

  async _selectBaseVm(metadata) {
    // for each disk , get the parent
    const baseUuidToSrcVdi = new Map()

    // no previous backup for a base( =key) backup
    if (metadata.isBase) {
      return
    }
    await asyncEach(Object.entries(metadata.vdis), async ([id, vdi]) => {
      const isDifferencing = metadata.isVhdDifferencing[id]
      if (isDifferencing) {
        const vmDir = getVmBackupDir(metadata.vm.uuid)
        const path = `${vmDir}/${metadata.vhds[id]}`
        // don't catch error : we can't recover if the source vhd are missing
        await Disposable.use(
          openDisposableDisk({ handler: this._sourceRemoteAdapter._handler, path, ignoreBlockIndexes: true }),
          disk => {
            baseUuidToSrcVdi.set(disk.getParentUuid(), vdi.$snapshot_of$uuid)
          }
        )
      }
    })

    const presentBaseVdis = new Map(baseUuidToSrcVdi)
    await this._callWriters(writer => writer.checkBaseVdis(presentBaseVdis), 'writer.checkBaseVdis()', false)
    // check if the parent vdi are present in all the remotes
    baseUuidToSrcVdi.forEach((srcVdiUuid, baseUuid) => {
      if (!presentBaseVdis.has(baseUuid)) {
        throw new Error(`Missing vdi ${baseUuid} which is a base for a delta`)
      }
    })
    // yeah , let's go
  }

  /**
   * the block files can be copied as stored, never decompressed nor recompressed, if all the writers write VHD
   * directories with the same compression (the source disks must also use it, checked per disk when reading)
   * @returns {string | undefined} the common compression, undefined if a writer writes plain VHD files or if they differ
   */
  #getRawBlocksCompression() {
    const compressions = new Set([...this._writers].map(writer => writer.getVhdDirectoryCompression()))
    // a single undefined value means plain VHD files on every writer: no raw blocks either
    return compressions.size === 1 ? [...compressions][0] : undefined
  }

  async _run() {
    const transferList = await this._computeTransferList(({ mode }) => mode === 'delta')
    // the source remote writes with the same compression as all the writers: the blocks can be copied as stored
    // this is based on the remote configurations, each source disk checks its own compression since it may predate a
    // configuration change, and falls back to a normal read
    const writersCompression = this.#getRawBlocksCompression()
    const rawBlocksCompression =
      writersCompression === this._sourceRemoteAdapter.getVhdDirectoryCompression() ? writersCompression : undefined
    const nbTransferrableVms = transferList.length
    let nbTransferredVms = 0
    for (const metadata of transferList) {
      // an abort during the previous VM's writer steps: its disks would be opened and never closed
      Task.abortSignal?.throwIfAborted()
      assert.strictEqual(metadata.mode, 'delta')
      const incrementalExport = await this._sourceRemoteAdapter.readIncrementalVmBackup(metadata, undefined, {
        useChain: false,
        rawBlocksCompression,
      })
      // don't trust metadata too much
      // recompute if it's a base backup
      // recompute if disks are differencing or not
      const isVhdDifferencing = {}

      for (const key in incrementalExport.disks) {
        let disk = incrementalExport.disks[key]
        isVhdDifferencing[key] = disk.isDifferencing()
        disk.addProgressHandler(new TaskProgressHandler())
        // each disk is read once, whatever the number of writers
        disk = meterDisk(disk, incrementalExport.vdis[key])
        disk = new ThrottledDisk(disk, this._throttleGenerator)
        incrementalExport.disks[key] = new SynchronizedDisk(disk)
      }

      const hasDifferencingDisk = Object.values(isVhdDifferencing).includes(true)
      if (metadata.isBase === hasDifferencingDisk) {
        warn(`Metadata isBase and real disk value are different`, {
          metadataIsBase: metadata.isBase,
          diskIsBase: !hasDifferencingDisk,
          isVhdDifferencing,
        })
      }
      metadata.isBase = !hasDifferencingDisk
      metadata.isVhdDifferencing = isVhdDifferencing
      await this._selectBaseVm(metadata)
      await this._callWriters(writer => writer.prepare({ isBase: metadata.isBase }), 'writer.prepare()')

      await this._callWriters(
        writer =>
          writer.transfer({
            deltaExport: forkDeltaExport(incrementalExport, writer.constructor.name),
            includeNonNbdQcow2Fix: metadata.includeNonNbdQcow2Fix,
            isVhdDifferencing,
            timestamp: metadata.timestamp,
            vm: metadata.vm,
            vmSnapshot: metadata.vmSnapshot,
          }),
        'writer.transfer()'
      )

      await this._callWriters(writer => writer.cleanup(), 'writer.cleanup()')
      // for healthcheck
      this._vm = metadata.vm
      nbTransferredVms++
      Task.set('progress', Math.round((nbTransferredVms * 100) / nbTransferrableVms))
    }
    Task.set('progress', 100)
    this._hasTransferredData = transferList.length > 0
  }
}

export const IncrementalRemote = IncrementalRemoteVmBackupRunner
