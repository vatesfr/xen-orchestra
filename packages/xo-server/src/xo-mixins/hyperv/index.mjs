import { decorateWith } from '@vates/decorate-with'
import { V2V_PLATFORM, V2V_SNAPSHOT_NAME, V2V_START_BLOCKED_REASON, V2V_VM_OTHER_CONFIG } from '@vates/types'
import { WinrmClient } from '@vates/winrm'
import { defer as deferrable } from 'golike-defer'
import { Disposable } from 'promise-toolbox'
import { Task } from '@xen-orchestra/mixins/Tasks.mjs'
import asyncMapSettled from '@xen-orchestra/async-map/legacy.js'
import { HypervExplorer } from '@xen-orchestra/hyperv-explorer'
import { createLogger } from '@xen-orchestra/log'
import OTHER_CONFIG_TEMPLATE from '../../xapi/other-config-template.mjs'
import { getCoresPerSocket } from '../vmware/_cpuTopology.mjs'
import { assertKnownDevices, resolveDestinations } from '../vmware/_deviceMapping.mjs'
import { findUnresumableDisks, importMarksOf, VDI_DISK_PATH_KEY } from '../vmware/_diskIdentity.mjs'
import { assertImportable, assertSourceUnchanged, planFinalPass, planPasses } from './_plan.mjs'
import { checkSmb, mountShares } from './_smbMounts.mjs'
import { importDisksFromSmb } from './importDisksFromSmb.mjs'

const { warn } = createLogger('xo:mixins:hyperv')

// written with `sourceVmId` on the imported VM: the id of a VM is only meaningful on its platform
const SOURCE_PLATFORM = V2V_PLATFORM.HYPERV

// WinRM over HTTP
const DEFAULT_PORT = 5985

// same as the snapshot the import from VMware takes
const CHECKPOINT_NAME = '[V2V] migration to XCP-ng'

// The orchestration below follows the import from VMware (`../vmware/index.mjs`), whose steps are private
// methods: #findBaseVM, #updateVmMetadata, #cleanUpFailedImport, #createVmAndNetworks, #assertDisksCanBeResumed,
// #restoreImportMarks, #importDisks and #startVm are adapted copies, to be factored with their originals
export default class MigrateHypervVm {
  constructor(app) {
    this._app = app
  }

  // nothing is sent before the first script: a host which cannot be reached, or which refuses the account, fails
  // the first call with a `WinrmError`
  #connect({ host, port, username, password }) {
    const client = new WinrmClient({ host, port, username, password })
    return new Disposable(
      // failing to close is not worth failing a job: the host closes an idle connection by itself
      () => client.close().catch(error => warn('failed to close the WinRM connection', { error, host })),
      new HypervExplorer({ powerShell: client })
    )
  }

  async checkHypervDependencies() {
    return { smb: checkSmb() }
  }

  getHypervInventory({ host, port, username, password }) {
    return Disposable.use(this.#connect({ host, port, username, password }), explorer => explorer.getInventory())
  }

  async #findBaseVM(xapi, metadata) {
    const { id: vmId, currentCheckpointId } = metadata
    const candidates = Object.values(xapi.objects.indexes.type.VM).filter(
      object =>
        object.is_a_snapshot === false &&
        object.other_config.sourcePlatform === SOURCE_PLATFORM &&
        object.other_config.sourceVmId === vmId &&
        object.other_config.sourceSnapshotId === currentCheckpointId &&
        object.blocked_operations?.start === V2V_START_BLOCKED_REASON &&
        object.blocked_operations?.start_on === V2V_START_BLOCKED_REASON
    )
    if (candidates.length === 0) {
      Task.info(`No previously transfered VM found, do a full transfer`)
      return
    }
    if (candidates.length > 1) {
      Task.warning(`More than one candidate found, fall back to full import to ensure data security`)
      return
    }
    // exactly one VM found
    Task.info(`Found VM, resuming transfer.`)
    return candidates[0]
  }

  async #updateVmMetadata(xapiVm, metadata) {
    // update memory, nb cpu
    const props = {
      coresPerSocket: getCoresPerSocket(metadata.cpus, xapiVm.platform['cores-per-socket']),
      cpus: metadata.cpus,
      cpusMax: metadata.cpus,
    }
    if (metadata.memory >= xapiVm.memory_static_min) {
      props.memory = metadata.memory
    } else {
      warn(
        `cannot lower ${xapiVm.uuid}'s memory below its current minimum (${xapiVm.memory_static_min}), keeping it unchanged`
      )
    }

    await xapiVm.$xapi.editVm(xapiVm.$ref, props)
    return xapiVm
  }

  /**
   * On a failed import, destroys the VM, with its disks and its VIFs, as long as no run can resume from it,
   * i.e. the first pass has not written `sourceVmId`. Once written, the VM is kept, whatever fails after: a
   * partial import is found again by `#findBaseVM` and a run resumes it, a complete one is not (the delta pass
   * removed `sourceSnapshotId`), it is left to the user
   *
   * @param {{ $xapi: import('xen-api').Xapi, $ref: string, uuid: string }} vm
   * @param {boolean} isRunning whether the source was running, i.e. imported in two passes
   */
  async #cleanUpFailedImport(vm, isRunning) {
    const xapi = vm.$xapi
    const otherConfig = await xapi.getField('VM', vm.$ref, 'other_config')
    if (otherConfig[V2V_VM_OTHER_CONFIG.SOURCE_VM_ID] === undefined) {
      await xapi.VM_destroy(vm.$ref)
      return
    }
    const isComplete = isRunning && otherConfig[V2V_VM_OTHER_CONFIG.SOURCE_SNAPSHOT_ID] === undefined
    Task.warning(
      isComplete
        ? `the VM ${vm.uuid} is kept: its disks are completely imported, but a new run of the import will not resume it. Rename it and unblock its start to use it, or delete it`
        : `the VM ${vm.uuid} is kept: a new run of the import will resume it`
    )
  }

  async #createVmAndNetworks($defer, { metadata, network: defaultNetwork, networksByNic, template, xapi }) {
    const { cpus, firmware, generation, memory, name, nics } = metadata

    const isRunning = metadata.powerState !== 'poweredOff'
    const existingVm = await this.#findBaseVM(xapi, metadata)
    if (existingVm !== undefined) {
      $defer.onFailure(() => this.#cleanUpFailedImport(existingVm, isRunning))
      return { isResumed: true, vm: await this.#updateVmMetadata(existingVm, metadata) }
    }
    // no reliable candidate : create a new VM
    let vm
    // returns nothing: the whole VM would be kept as the result of the task
    await Task.run({ properties: { name: 'creating VM on XCP side' } }, async () => {
      vm = await xapi._getOrWaitObject(
        await xapi.VM_create({
          ...OTHER_CONFIG_TEMPLATE,
          memory_dynamic_max: memory,
          memory_dynamic_min: memory,
          memory_static_max: memory,
          // allow the user to reduce the memory of this VM to the limit set by the template
          // but it shouldn't be less than the actual memory
          memory_static_min: Math.min(template.memory_static_min, memory),
          name_description: `from Hyper-V -- generation ${generation} -- template used:${template.name_label}`,
          name_label: name,
          platform: {
            ...template.platform,
            'cores-per-socket': String(getCoresPerSocket(cpus, template.platform['cores-per-socket'])),
          },
          VCPUs_at_startup: cpus,
          VCPUs_max: cpus,
        })
      )
      // with its disks and its VIFs, as long as the first pass has not written `sourceVmId`: the VDIs already
      // imported would only be left behind on the SR. Nothing is still importing into the VDIs by then: a
      // failed disk aborts the others, and `importDisksFromSmb` waits for every one of them to end
      $defer.onFailure(() => this.#cleanUpFailedImport(vm, isRunning))
      await Promise.all([
        vm.update_HVM_boot_params('firmware', firmware),
        vm.update_platform('device-model', 'qemu-upstream-' + (firmware === 'uefi' ? 'uefi' : 'compat')),
        asyncMapSettled(['start', 'start_on'], op => vm.update_blocked_operations(op, V2V_START_BLOCKED_REASON)),
        vm.set_name_label(`[Importing...] ${name}`),
      ])

      const vifDevices = await xapi.call('VM.get_allowed_VIF_devices', vm.$ref)

      await Promise.all(
        nics.map(async (nic, i) => {
          await xapi.VIF_create(
            {
              device: vifDevices[i],
              network: (networksByNic[nic.key] ?? defaultNetwork).$ref,
              VM: vm.$ref,
            },
            {
              // XAPI generates the address of a NIC which has none yet
              MAC: nic.macAddress,
            }
          )
        })
      )
    })
    return { isResumed: false, vm }
  }

  /**
   * Refuses to resume a previous import when a disk cannot be: its position is held by a VDI the
   * first pass of this run would not resume from, so its `VBD_create` would fail once the other
   * disks have started transferring. Two causes, told apart by the mark of the VDI:
   *  - no mark: a VDI XO did not import, e.g. one moved to another SR, which drops its marks. An
   *    unmarked VDI cannot be told from a half-imported one, the user detaches or deletes it
   *  - a mark this pass does not import: the attached file, left by a delta pass that did not
   *    complete without the VM being reverted (e.g. xo-server stopped), or a file the source no longer has
   *
   * @param {{ $xapi: import('xen-api').Xapi, uuid: string, VBDs: string[], $getDisks: () => Promise<string[]> }} vm the XAPI VM resumed from
   * @param {Record<string, ReadonlyArray<{ diskPath: string }>>} chainsByKey what creates the VBD of each disk
   * @param {string} vmId the source VM
   * @throws {Error & { code: 'UNRESUMABLE_DISKS' }}
   */
  async #assertDisksCanBeResumed(vm, chainsByKey, vmId) {
    const xapi = vm.$xapi
    const [vbds, vdis] = await Promise.all([
      xapi.getRecords('VBD', vm.VBDs),
      vm.$getDisks().then(vdiRefs => xapi.getRecords('VDI', vdiRefs)),
    ])
    const vmDisks = Object.values(chainsByKey).flat()
    const unresumable = findUnresumableDisks(vbds, vdis, chainsByKey, vmDisks)
    if (unresumable.length === 0) {
      return
    }
    const disks = unresumable.map(({ node, userdevice, vdiRef }) => {
      const vdi = vdis.find(vdi => vdi.$ref === vdiRef)
      return { node, userdevice, vdiUuid: vdi?.uuid, importedDiskPath: vdi?.other_config?.[VDI_DISK_PATH_KEY] }
    })
    const describe = ({ node, userdevice, vdiUuid }) => `${node} (position ${userdevice}, VDI ${vdiUuid})`
    const unmarked = disks.filter(({ importedDiskPath }) => importedDiskPath === undefined)
    const staleMarked = disks.filter(({ importedDiskPath }) => importedDiskPath !== undefined)
    let message = `the previous import of VM ${vm.uuid} cannot be resumed.`
    if (unmarked.length !== 0) {
      message += ` The position of these disks is held by a VDI XO did not import, e.g. one moved to another SR, which drops its import marks: ${unmarked.map(describe).join(', ')}. Detach or delete these VDIs from the VM to import the disks in full.`
    }
    if (staleMarked.length !== 0) {
      message += ` These disks were imported from a file this run does not read first: ${staleMarked.map(describe).join(', ')}. When a delta import did not complete, revert the VM to its latest "${V2V_SNAPSHOT_NAME.AFTER_PARTIAL_IMPORT}" snapshot. When a checkpoint of the source has been deleted since, its files are no longer the ones which were imported: delete the VM to import it in full.`
    }
    message += ' Then run the import again'
    /** @type {Error & { code?: string }} */
    const error = new Error(message)
    error.code = 'UNRESUMABLE_DISKS'
    Object.assign(error, { vmId, vmUuid: vm.uuid, disks })
    throw error
  }

  /**
   * Puts the import marks of the snapshot's VDIs back on the VDIs of the VM, after a `VM.revert`.
   *
   * XAPI reverts a VDI in place when the SR implements `VDI.revert`: its record is kept, with the
   * marks as the delta pass left them, i.e. the attached file for a disk whose delta completed. The
   * next run would then skip that delta. Only the fallback, a clone of the snapshot's VDI, carries
   * the snapshot's marks, where this is a no-op
   *
   * @param {import('xen-api').Xapi} xapi
   * @param {string} snapshotRef the snapshot the VM was reverted to
   * @param {string} vmRef
   */
  async #restoreImportMarks(xapi, snapshotRef, vmRef) {
    const getDiskVbds = async ref =>
      (await xapi.getRecords('VBD', await xapi.getField('VM', ref, 'VBDs'))).filter(vbd => vbd.type === 'Disk')
    const [snapshotVbds, vmVbds] = await Promise.all([getDiskVbds(snapshotRef), getDiskVbds(vmRef)])
    for (const snapshotVbd of snapshotVbds) {
      // the revert gives the VM the VBDs of the snapshot: a position is on both, or on neither
      const vmVbd = vmVbds.find(vbd => vbd.userdevice === snapshotVbd.userdevice)
      if (vmVbd === undefined) {
        continue
      }
      const snapshotVdi = await xapi.getRecord('VDI', snapshotVbd.VDI)
      await xapi.setFieldEntries('VDI', vmVbd.VDI, 'other_config', importMarksOf(snapshotVdi))
    }
  }

  /**
   * Imports the files the source is attached to, which is off: every file of every chain, into new VDIs or as
   * a delta into the VDIs of a previous pass.
   *
   * @param {object} params
   * @param {string} [params.partialSnapshotRef] snapshot of the VM whose disks hold what a previous pass read: the
   *   VM is reverted to it when this pass fails
   */
  async #importAttachedFiles({ chainsByKey, getFile, getMetadata, metadata, partialSnapshotRef, sr, srsByKey, vm }) {
    const { id: vmId } = metadata
    try {
      await importDisksFromSmb({ chainsByKey, getFile, sr, srsByKey, vm, vmId })
      // Hyper-V writes these files as soon as the source is started: read during that, a disk is torn.
      // Before anything tells the import complete. A source started then stopped again in between is not
      // detected
      await Task.run({ properties: { name: 'checking the source VM has not changed' } }, async () => {
        assertSourceUnchanged(metadata, await getMetadata())
      })
    } catch (error) {
      if (partialSnapshotRef === undefined) {
        throw error
      }
      // the disks whose delta completed are marked with the attached file, the others are not: the
      // next run could not tell what each one needs. Back to the snapshot, every disk is marked
      // with what the first pass read, and the delta is read again from the files of the source,
      // which covers what the source writes if it is started again before the next run
      await Task.run(
        { properties: { name: 'reverting the VM to the snapshot of the partial import' }, cleanup: true },
        async () => {
          await sr.$xapi.callAsync('VM.revert', partialSnapshotRef)
          await this.#restoreImportMarks(sr.$xapi, partialSnapshotRef, vm.$ref)
        }
      ).catch(revertError => {
        warn('failed to revert the VM to the snapshot of the partial import', {
          error: revertError,
          snapshotRef: partialSnapshotRef,
          vmId,
          vmUuid: vm.uuid,
        })
        // a revert done by hand can leave the marks as they are too (see #restoreImportMarks): the
        // next run then refuses to resume the disks marked with the attached file
        Task.warning(
          `the VM could not be reverted to its "${V2V_SNAPSHOT_NAME.AFTER_PARTIAL_IMPORT}" snapshot, or its disks did not get the marks of that snapshot back: ${revertError.message}. Revert it, then check that the ${VDI_DISK_PATH_KEY} of each of its disks matches the one of the snapshot's disk at the same position, before running the import again`
        )
      })
      throw error
    }
  }

  async #importDisks({ explorer, getFile, getMetadata, isResumed, metadata, sourceId, sr, srsByKey, stopSource, vm }) {
    const { currentCheckpointId, id: vmId } = metadata
    const { chainsToCheck, coldChainsByKey, isRunning } = planPasses(metadata)
    const xapi = sr.$xapi

    const takeSnapshot = async name_label => {
      let snapshotRef
      // returns nothing: what a step returns is kept as the result of its task
      await Task.run({ properties: { name: 'taking a snapshot of the imported VM' } }, async () => {
        snapshotRef = await vm.$snapshot({ name_label })
      })
      return snapshotRef
    }
    const markVm = () =>
      xapi.setFieldEntries('VM', vm.$ref, 'other_config', {
        sourcePlatform: SOURCE_PLATFORM,
        [V2V_VM_OTHER_CONFIG.SOURCE_VM_ID]: vmId,
        [V2V_VM_OTHER_CONFIG.SOURCE_SNAPSHOT_ID]: currentCheckpointId,
        // read by the XO6 front: a clone, a restore or a replica inherits these keys, but not the UUID of the VM
        [V2V_VM_OTHER_CONFIG.IMPORTED_VM_UUID]: vm.uuid,
        [V2V_VM_OTHER_CONFIG.SOURCE_ID]: sourceId,
        [V2V_VM_OTHER_CONFIG.SOURCE_VM_INSTANCE_UUID]: vmId,
      })

    // what the pass reading the attached files is planned from: the source as it is once off
    let offMetadata = metadata
    // the state a run resumes from: every disk marked with a file frozen by a checkpoint
    let partialSnapshotRef
    if (isRunning) {
      if (!stopSource) {
        Task.warning(`Data after the last checkpoint on Hyper-V won't be migrated to XCP-ng`)
      }
      // before anything is transferred or the source VM is stopped: the disks transfer in parallel,
      // one failing on its VBD would interrupt the delta of the others, which is then lost
      await this.#assertDisksCanBeResumed(vm, chainsToCheck, vmId)
      await importDisksFromSmb({ chainsByKey: coldChainsByKey, getFile, sr, srsByKey, vm, vmId })
      await markVm()
      partialSnapshotRef = await takeSnapshot(V2V_SNAPSHOT_NAME.AFTER_PARTIAL_IMPORT)
      if (!stopSource) {
        Task.info(`VM was running, no stop source. We'll keep the partial import.`)
        return
      }
      await Task.run({ properties: { name: 'stopping source VM' } }, async () => {
        // a clean shut down when the guest allows it: turning the VM off leaves the file systems dirty
        const stoppedBy = await explorer.shutdownVm(vmId, { signal: Task.abortSignal })
        if (stoppedBy === 'turnOff') {
          Task.warning('the guest could not be shut down cleanly, it was turned off')
        }
      })
      // the first pass may have lasted for hours: a checkpoint taken since has frozen the file the source
      // was attached to and attached it to a new one, a disk may have been added
      offMetadata = await Task.run(
        { properties: { name: 'updating metadata after stopping the source VM' } },
        getMetadata
      )
    }

    const chainsByKey = planFinalPass(offMetadata)
    // nothing has been transferred into the disks yet: a refusal leaves the partial import as it is
    await this.#assertDisksCanBeResumed(vm, chainsByKey, vmId)
    if (!isRunning && isResumed) {
      // the source of a partial import has been stopped since: same state to come back to as when XO stops it
      partialSnapshotRef = await takeSnapshot(V2V_SNAPSHOT_NAME.AFTER_PARTIAL_IMPORT)
    }
    await this.#importAttachedFiles({
      chainsByKey,
      getFile,
      getMetadata,
      metadata: offMetadata,
      partialSnapshotRef,
      sr,
      srsByKey,
      vm,
    })

    if (isRunning) {
      await xapi.setFieldEntries('VM', vm.$ref, 'other_config', {
        sourcePlatform: SOURCE_PLATFORM,
        sourceVmId: vmId,
        sourceSnapshotId: null,
      })
      await takeSnapshot(V2V_SNAPSHOT_NAME.COMPLETE_IMPORT)
    } else {
      await markVm()
      await takeSnapshot(V2V_SNAPSHOT_NAME.AFTER_COMPLETE_IMPORT)
    }
  }

  // once the import is complete and the lock on start removed: failing to start the VM must not fail the import,
  // which would destroy the VM
  async #startVm({ metadata, vm }) {
    const xapi = vm.$xapi
    try {
      await Task.run({ properties: { name: 'starting the VM' } }, () => xapi.call('VM.start', vm.$ref, false, false))
    } catch (error) {
      warn('failed to start the imported VM', { error, vmId: vm.uuid, sourceVmId: metadata.id })
      Task.warning(`the VM could not be started: ${error.message}`)
    }
  }

  @decorateWith(deferrable)
  async migrationFromHyperv(
    $defer,
    {
      host,
      port = DEFAULT_PORT,
      username,
      password,
      sr: srId,
      network: networkId,
      // optional overrides of `sr` by disk key (e.g. `scsi0:0`) and of `network` by NIC key
      disks: srIdsByKey = {},
      nics: networkIdsByNic = {},
      vm: vmId,
      stopSource,
      template: templateId,
      // start the VM once the import is complete. Off by default
      startVm = false,
    }
  ) {
    const app = this._app
    const hyperv = this.#connect({ host, port, username, password })
    // the connection is kept for the whole import: the source is only stopped once the first pass is done
    $defer(() => hyperv.dispose())
    const explorer = hyperv.value
    const sr = app.getXapiObject(srId)
    const template = app.getXapiObject(templateId)
    const xapi = sr.$xapi

    const getMetadata = () => explorer.getVmMetadata(vmId, { signal: Task.abortSignal })
    let metadata = await Task.run({ properties: { name: 'get metadata' } }, getMetadata)
    // before anything is done on either side: a mapping which cannot be applied would import the
    // device to the default destination
    assertKnownDevices(
      { disks: metadata.disks.map(disk => ({ node: disk.key })), networks: metadata.nics },
      { srIdsByNode: srIdsByKey, networkIdsByNic, vmId }
    )
    assertImportable(metadata)
    const {
      srsByNode: srsByKey,
      network,
      networksByNic,
    } = resolveDestinations(app, { sr, srId, networkId, srIdsByNode: srIdsByKey, networkIdsByNic, vmId })

    Task.abortSignal?.throwIfAborted()
    let mounts
    // Before the checkpoint: a share which cannot be mounted (port closed, account refused, mount.cifs
    // missing) must not leave a checkpoint growing on the source.
    // returns nothing: what a step returns is kept as the result of its task
    await Task.run({ properties: { name: 'mounting the shares of the source' } }, async () => {
      mounts = await mountShares({
        host,
        username,
        password,
        paths: metadata.disks.flatMap(disk => disk.chainPaths),
        remoteOptions: app.config.get('remoteOptions'),
      })
    })
    // every transfer is awaited below, nothing is left reading the files when this returns
    $defer(() => mounts.dispose())

    // a running VM is only read up to a checkpoint: Hyper-V writes the files its disks are attached to
    if (metadata.powerState !== 'poweredOff' && metadata.currentCheckpointId === undefined) {
      try {
        await Task.run({ properties: { name: 'taking a checkpoint of the source VM' } }, () =>
          explorer.createCheckpoint(vmId, CHECKPOINT_NAME, { signal: Task.abortSignal })
        )
      } catch (cause) {
        Task.abortSignal?.throwIfAborted()
        // only what Hyper-V answered: a host which no longer answers has nothing to do with the checkpoints
        if (cause.code !== 'POWERSHELL_FAILED') {
          throw cause
        }
        /** @type {Error & { code?: string }} */
        const error = new Error(
          // the message of Hyper-V is on several lines
          `the VM ${metadata.name} is running and Hyper-V could not take a checkpoint of it. Enable the checkpoints of the VM, or shut it down, then run the import again. Hyper-V answered: ${cause.message.replace(/\s+/g, ' ')}`,
          { cause }
        )
        error.code = 'HYPERV_CHECKPOINT_FAILED'
        Object.assign(error, { vmId })
        throw error
      }
      // nothing removes it: a run which imports the VM needs it until the import is complete, and the next
      // run of a failed one reads up to it instead of taking another one
      $defer.onFailure(() =>
        Task.warning(
          `the checkpoint "${CHECKPOINT_NAME}" taken by this import has been left on the VM ${metadata.name}: the next run of the import uses it. Delete it on the Hyper-V host if the import is given up`
        )
      )
      metadata = await Task.run({ properties: { name: 'updating metadata after taking a checkpoint' } }, getMetadata)
      assertImportable(metadata)
      // the files of a checkpoint are created next to the ones they freeze: there is nothing more to mount,
      // which is checked now rather than once the VM is created
      metadata.disks.flatMap(disk => disk.chainPaths).forEach(mounts.value)
    }
    if (metadata.secureBoot) {
      Task.warning('Secure Boot is enabled on the source: it is not enabled on the imported VM')
    }

    Task.abortSignal?.throwIfAborted()
    const { isResumed, vm } = await this.#createVmAndNetworks($defer, {
      metadata,
      network,
      networksByNic,
      template,
      xapi,
    })
    Task.abortSignal?.throwIfAborted()
    await xapi.barrier()
    await this.#importDisks({
      explorer,
      getFile: mounts.value,
      getMetadata,
      isResumed,
      metadata,
      // the id of a VM is only unique on its host
      sourceId: `${host.trim().toLowerCase()}:${port}`,
      sr,
      srsByKey,
      stopSource,
      vm,
    })
    Task.abortSignal?.throwIfAborted()
    const isComplete = stopSource || metadata.powerState === 'poweredOff'
    // the VM is only started once the import is complete
    if (!isComplete && startVm) {
      Task.info('the import is partial: the VM is not started until an import completes it')
    }
    await Task.run({ properties: { name: 'Finishing transfer' } }, async () => {
      // remove the importing in label
      await vm.set_name_label(metadata.name)

      // remove lock on start if the VM has been completly imported
      if (isComplete) {
        await asyncMapSettled(['start', 'start_on'], op => vm.update_blocked_operations(op, null))
      }
    })

    if (startVm && isComplete) {
      await this.#startVm({ metadata, vm })
    }

    return vm.uuid
  }
}
