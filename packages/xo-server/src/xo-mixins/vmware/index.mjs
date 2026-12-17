import { decorateWith } from '@vates/decorate-with'
import { V2V_START_BLOCKED_REASON, V2V_VM_OTHER_CONFIG } from '@vates/types'
import { defer as deferrable } from 'golike-defer'
import { Disposable, fromEvent } from 'promise-toolbox'
import { Task } from '@xen-orchestra/mixins/Tasks.mjs'
import asyncMapSettled from '@xen-orchestra/async-map/legacy.js'
import { createLogger } from '@xen-orchestra/log'
import Esxi from '@xen-orchestra/vmware-explorer/esxi.mjs'
import { checkDependencies } from '@xen-orchestra/vmware-explorer/checks.mjs'
import { VDI_FORMAT_VHD } from '@xen-orchestra/xapi'
import OTHER_CONFIG_TEMPLATE from '../../xapi/other-config-template.mjs'
import { importDisksFromDatastore, importStream } from './importDisksfromDatastore.mjs'
import { buildDiskChainByNode } from './buildChainByNode.mjs'
import { getCoresPerSocket } from './_cpuTopology.mjs'
import { assertKnownDevices, resolveDestinations } from './_deviceMapping.mjs'
import { findUnresumableDisks, importMarksOf, VDI_DISK_PATH_KEY } from './_diskIdentity.mjs'
import { getSourceId } from './_sourceId.mjs'
import { findDockingIso, dockImportedVm } from './_docking.mjs'
import { FIRST_BOOT_LEFT_TO_XO, isFirstBootLeftToXo } from './_dockingInputs.mjs'
import { firstBootOfDockedVm } from './_firstBoot.mjs'
import { acquireSatellite, getSatelliteIdentity, mountDiskOnSatellite } from './_satellite.mjs'
import { join } from 'node:path'
import { finished, PassThrough } from 'node:stream'
import { Ref } from 'xen-api'

const { warn } = createLogger('xo:mixins:vmware')

// written with `sourceVmId` on the imported VM: the id of a VM is only meaningful on its platform.
// The imports made before this key existed are all from VMware
const SOURCE_PLATFORM = 'vmware'
const isFromThisPlatform = otherConfig => (otherConfig.sourcePlatform ?? SOURCE_PLATFORM) === SOURCE_PLATFORM

/**
 * @typedef {{ isDocked: true, reports: object }} DockedGuest - with the reports of `dockImportedVm`
 * @typedef {{ isDocked: false }} UndockedGuest - the docking failed, the task says why
 */

// once XO stops following a first boot which waits for it, the user has to take over
const withFirstBootHint = (message, reports = {}) =>
  isFirstBootLeftToXo(reports) ? `${message}. ${FIRST_BOOT_LEFT_TO_XO}` : message

export default class MigrateVm {
  // the SSH keys of this XO for its satellites, read once
  #satelliteIdentity

  constructor(app) {
    this._app = app
  }

  async #connectToEsxi(host, user, password, sslVerify) {
    const esxi = new Esxi(host, user, password, sslVerify)
    // returns nothing: what a step returns is kept as the result of its task
    await Task.run({ properties: { name: `connecting to ${host}` } }, async () => {
      try {
        await fromEvent(esxi, 'ready')
      } catch (error) {
        // the login may have succeeded even though connecting did not, e.g. when it is listing the
        // datacenters which failed: that session would linger on the host until it expires
        await this.#closeEsxi(esxi, host)
        throw error
      }
    })
    return new Disposable(() => this.#closeEsxi(esxi, host), esxi)
  }

  // a session is not released when this process ends, it lingers on the host until it expires, and
  // a host only accepts a limited number of them. Failing to close is not worth failing a job
  #closeEsxi(esxi, host) {
    return esxi.close().catch(error => warn('failed to close the ESXi session', { error, host }))
  }

  connectToEsxiAndList({ host, user, password, sslVerify }) {
    return Disposable.use(this.#connectToEsxi(host, user, password, sslVerify), esxi => esxi.getAllVmMetadata())
  }

  getEsxiInventory({ host, user, password, sslVerify }) {
    return Disposable.use(this.#connectToEsxi(host, user, password, sslVerify), esxi => esxi.getInventory())
  }

  async #findBaseVM(xapi, metadata) {
    const { vmId, snapshots } = metadata
    const candidates = Object.values(xapi.objects.indexes.type.VM).filter(
      object =>
        object.is_a_snapshot === false &&
        isFromThisPlatform(object.other_config) &&
        object.other_config.sourceVmId === vmId &&
        object.other_config.sourceSnapshotId === snapshots?.current &&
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
    // update memory, nb cpu, name, description

    // a VM created before XO-3634 may still have a topology that does not divide the vCPU count
    const props = {
      coresPerSocket: getCoresPerSocket(metadata.nCpus, xapiVm.platform['cores-per-socket']),
      cpus: metadata.nCpus,
      cpusMax: metadata.nCpus,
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
   * On a failed import, destroys the VM, with its disks, its VIFs and its CD drive, as long as no run
   * can resume from it, i.e. the first pass has not written `sourceVmId`. Once written, the VM is
   * kept, whatever fails after: a partial import is found again by `#findBaseVM` and a run resumes
   * it, a complete one is not (the delta pass removed `sourceSnapshotId`), it is left to the user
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
    const { cdrom, guestId, firmware, memory, name_label, networks, nCpus } = metadata

    const isRunning = metadata.powerState !== 'poweredOff'
    const existingVm = await this.#findBaseVM(xapi, metadata)
    if (existingVm !== undefined) {
      $defer.onFailure(() => this.#cleanUpFailedImport(existingVm, isRunning))
      return this.#updateVmMetadata(existingVm, metadata)
    }
    // no reliable candidate : create a new VM
    let vm
    // returns nothing: the whole VM would be kept as the result of the task
    await Task.run({ properties: { name: 'creating VM on XCP side' } }, async () => {
      // got data, ready to start creating
      vm = await xapi._getOrWaitObject(
        await xapi.VM_create({
          ...OTHER_CONFIG_TEMPLATE,
          memory_dynamic_max: memory,
          memory_dynamic_min: memory,
          memory_static_max: memory,
          // allow the user to reduce the memory of this VM to the limit set by the template
          // but it shouldn't be less than the actual memory
          memory_static_min: Math.min(template.memory_static_min, memory),
          name_description: `from esxi -- source guest id :${guestId} -- template used:${template.name_label}`,
          name_label,
          platform: {
            ...template.platform,
            'cores-per-socket': String(getCoresPerSocket(nCpus, template.platform['cores-per-socket'])),
          },
          VCPUs_at_startup: nCpus,
          VCPUs_max: nCpus,
        })
      )
      // with its disks, its VIFs and its CD drive, as long as the first pass has not written
      // `sourceVmId`: the VDIs already imported would only be left behind on the SR. Nothing is still
      // importing into the VDIs by then: a failed disk aborts the others, and
      // `importDisksFromDatastore` waits for every one of them to end
      $defer.onFailure(() => this.#cleanUpFailedImport(vm, isRunning))
      await Promise.all([
        vm.update_HVM_boot_params('firmware', firmware),
        vm.update_platform('device-model', 'qemu-upstream-' + (firmware === 'uefi' ? 'uefi' : 'compat')),
        asyncMapSettled(['start', 'start_on'], op => vm.update_blocked_operations(op, V2V_START_BLOCKED_REASON)),
        vm.set_name_label(`[Importing...] ${name_label}`),
      ])

      const vifDevices = await xapi.call('VM.get_allowed_VIF_devices', vm.$ref)

      await Promise.all(
        networks.map(async (network, i) => {
          await xapi.VIF_create(
            {
              device: vifDevices[i],
              network: (networksByNic[network.key] ?? defaultNetwork).$ref,
              VM: vm.$ref,
            },
            {
              MAC: network.macAddress,
            }
          )
        })
      )

      if (cdrom) {
        await xapi.VBD_create({ type: 'CD', VM: vm.$ref, VDI: Ref.EMPTY })
      }
    })
    return vm
  }

  /**
   * Refuses to resume a previous import when a disk cannot be: its position is held by a VDI the
   * first pass of this run would not resume from, so its `VBD_create` would fail once the other
   * disks have started transferring. Two causes, told apart by the mark of the VDI:
   *  - no mark: a VDI XO did not import, e.g. one moved to another SR, which drops its marks. An
   *    unmarked VDI cannot be told from a half-imported one, the user detaches or deletes it
   *  - a mark this pass does not import: the active disk, left by a delta pass that did not
   *    complete without the VM being reverted (e.g. xo-server stopped). The source may have run
   *    since: the mark is stale, the user reverts the VM to the snapshot of the partial import
   *
   * @param {{ $xapi: import('xen-api').Xapi, uuid: string, VBDs: string[], $getDisks: () => Promise<string[]> }} vm the XAPI VM resumed from
   * @param {Record<string, ReadonlyArray<{ diskPath: string, uid: string }>>} chainsByNodes what the first pass imports, by node
   * @param {string} vmId the source VM
   * @throws {Error & { code: 'UNRESUMABLE_DISKS' }}
   */
  async #assertDisksCanBeResumed(vm, chainsByNodes, vmId) {
    const xapi = vm.$xapi
    const [vbds, vdis] = await Promise.all([
      xapi.getRecords('VBD', vm.VBDs),
      vm.$getDisks().then(vdiRefs => xapi.getRecords('VDI', vdiRefs)),
    ])
    // the same disks as the pass that creates the VBDs, to tell apart a path shared on two datastores
    const vmDisks = Object.values(chainsByNodes).flat()
    const unresumable = findUnresumableDisks(vbds, vdis, chainsByNodes, vmDisks)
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
      message += ` These disks were imported past what this run reads first, by a delta import that did not complete: ${staleMarked.map(describe).join(', ')}. Revert the VM to its latest "after partial import from V2V" snapshot.`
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
   * marks as the delta pass left them, i.e. the active disk for a disk whose delta completed. The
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

  // finds the satellite the disks of a VM are read through, deploying it when there is none. Before
  // anything is created on the XCP-ng side: a source no satellite can read fails the import first
  /** @returns {Promise<Function | undefined>} what attaches a disk to it, see `importStream` */
  async #findSatellite({ esxi, metadata, network, sourceId }) {
    const app = this._app
    const fileNames = Object.values(buildDiskChainByNode(metadata.disks, metadata.snapshots))
      .flat()
      .map(({ datastore, diskPath }) => `[${datastore}] ${diskPath}`)
    if (fileNames.length === 0) {
      // nothing to read
      return
    }

    this.#satelliteIdentity ??= getSatelliteIdentity(join(app.config.get('datadir'), 'v2v-satellite')).catch(error => {
      // a failure must not be memoized
      this.#satelliteIdentity = undefined
      throw error
    })
    const identity = await this.#satelliteIdentity

    let satellite
    // returns nothing: what a step returns is kept as the result of its task
    await Task.run({ properties: { name: 'looking for a satellite' } }, async () => {
      satellite = await acquireSatellite({
        esxi,
        fileNames,
        httpRequest: (url, options) => app.httpRequest(url, options),
        identity,
        imageUrl: app.config.getOptional('vmware.satellite.imageUrl'),
        network,
        signal: Task.abortSignal,
        sourceId,
      })
    })
    return (fileName, { signal }) => mountDiskOnSatellite({ esxi, fileName, identity, satellite, signal })
  }

  async #importDisks($defer, { esxi, metadata, mountDisk, sourceId, sr, srsByNode, stopSource, vm, vmId }) {
    const { disks, powerState, snapshots } = metadata

    const isRunning = powerState !== 'poweredOff'

    if (isRunning && !stopSource) {
      Task.warning(`Data after the last snapshot on vmware won't be migrated to XCP-ng`)
    }
    const chainsByNodes = await Task.run({ properties: { name: 'build disks and snapshots chains' } }, async () => {
      return buildDiskChainByNode(disks, snapshots)
    })
    const coldChainsByNodes = {}
    const runningChainByNodes = {}
    Object.entries(chainsByNodes).forEach(([key, chain]) => {
      const chainCopy = [...chain]
      if (isRunning) {
        const running = chainCopy.pop() // cold chain does not contain the running one anymore
        runningChainByNodes[key] = [running]
      }
      coldChainsByNodes[key] = chainCopy
    })
    // before anything is transferred or the source VM is stopped: the disks transfer in parallel,
    // one failing on its VBD would interrupt the delta of the others, which is then lost.
    // Checked against what creates the VBDs: the cold chain of the first pass, or the whole chain
    // where the cold one is empty, the second pass then imports that disk in full
    const chainsToCheck = Object.fromEntries(
      Object.entries(chainsByNodes).map(([node, chain]) => {
        const coldChain = coldChainsByNodes[node]
        return [node, coldChain.length === 0 ? chain : coldChain]
      })
    )
    await this.#assertDisksCanBeResumed(vm, chainsToCheck, vmId)
    // ensure the vmware session stays alive
    const interval = setInterval(
      () => {
        // a failure here is not fatal: the client logs in again when a call finds the session gone
        esxi.keepAlive().catch(error => warn('failed to keep the ESXi session alive', { error, vmId }))
      },
      15 * 60 * 1000
    )
    $defer(() => clearInterval(interval))
    await importDisksFromDatastore({
      chainsByNodes: coldChainsByNodes,
      esxi,
      mountDisk,
      sr,
      srsByNode,
      vm,
      vmId,
    })
    await sr.$xapi.setFieldEntries('VM', vm.$ref, 'other_config', {
      sourcePlatform: SOURCE_PLATFORM,
      [V2V_VM_OTHER_CONFIG.SOURCE_VM_ID]: vmId,
      [V2V_VM_OTHER_CONFIG.SOURCE_SNAPSHOT_ID]: snapshots?.current,
      // read by the XO6 front: a clone, a restore or a replica inherits these keys, but not the UUID of the VM
      [V2V_VM_OTHER_CONFIG.IMPORTED_VM_UUID]: vm.uuid,
      [V2V_VM_OTHER_CONFIG.SOURCE_ID]: sourceId,
      [V2V_VM_OTHER_CONFIG.SOURCE_VM_INSTANCE_UUID]: metadata.instanceUuid,
    })
    // the state a run resumes from: every disk marked with what the first pass read
    let importSnapshotRef
    await Task.run({ properties: { name: 'taking a snapshot of the imported VM' } }, async () => {
      importSnapshotRef = await vm.$snapshot({
        name_label: `after ${isRunning ? 'partial' : 'complete'} import from V2V`,
      })
    })
    if (isRunning) {
      if (stopSource) {
        await Task.run({ properties: { name: 'stopping source VM' } }, async () => {
          // a clean shut down when the guest allows it: a power off leaves the file systems dirty
          const stoppedBy = await esxi.shutdown(vmId, { signal: Task.abortSignal })
          if (stoppedBy === 'powerOff') {
            Task.warning('the guest could not be shut down cleanly, it was powered off')
          }
        })
        try {
          await importDisksFromDatastore({
            chainsByNodes,
            esxi,
            mountDisk,
            sr,
            srsByNode,
            vm,
            vmId,
          })
        } catch (error) {
          // the disks whose delta completed are marked with the active disk, the others are not: the
          // next run could not tell what each one needs. Back to the snapshot, every disk is marked
          // with what the first pass read, and the delta is read again from the snapshot of the source,
          // which covers what the source writes if it is started again before the next run
          await Task.run(
            { properties: { name: 'reverting the VM to the snapshot of the partial import' }, cleanup: true },
            async () => {
              await sr.$xapi.callAsync('VM.revert', importSnapshotRef)
              await this.#restoreImportMarks(sr.$xapi, importSnapshotRef, vm.$ref)
            }
          ).catch(revertError => {
            warn('failed to revert the VM to the snapshot of the partial import', {
              error: revertError,
              snapshotRef: importSnapshotRef,
              vmId,
              vmUuid: vm.uuid,
            })
            // a revert done by hand can leave the marks as they are too (see #restoreImportMarks): the
            // next run then refuses to resume as long as the source runs, but skips the delta of a disk
            // marked with the active disk once the source is stopped
            Task.warning(
              `the VM could not be reverted to its "after partial import from V2V" snapshot, or its disks did not get the marks of that snapshot back: ${revertError.message}. Revert it, then check that the esxi_diskPath of each of its disks matches the one of the snapshot's disk at the same position, before running the import again`
            )
          })
          throw error
        }
        await sr.$xapi.setFieldEntries('VM', vm.$ref, 'other_config', {
          sourcePlatform: SOURCE_PLATFORM,
          sourceVmId: vmId,
          sourceSnapshotId: null,
        })
        await Task.run({ properties: { name: 'taking a snapshot of the imported VM' } }, async () => {
          await vm.$snapshot({ name_label: 'complete import from V2V' })
        })
      } else {
        await Task.info(`VM was running, no stop source. We'll keep the partial import.`)
      }
    }
  }

  // once the import is complete, before the lock on start is removed: the VM cannot be started by somebody else
  // between two runs of the ISO. A failed docking does not fail the import: the data is there, the snapshot of the
  // import is the rollback
  /** @returns {Promise<DockedGuest | UndockedGuest>} */
  async #dockVm({ followFirstBoot, metadata, vm }) {
    const xapi = vm.$xapi
    try {
      let reports
      // returns nothing: each run of the ISO already traces its report in its own task
      await Task.run({ properties: { name: 'Autopilot docking: preparing the guest for XCP-ng' } }, async () => {
        reports = await dockImportedVm({ xapi, vmRef: vm.$ref, metadata, followFirstBoot })
      })
      return { isDocked: true, reports }
    } catch (error) {
      warn('the guest could not be docked', { error, vmId: vm.uuid, sourceVmId: metadata.vmId })
      Task.warning(withFirstBootHint(`the guest could not be docked: ${error.message}`, error.reports))
      return { isDocked: false }
    }
  }

  // once the import is complete and the lock on start removed: failing to start the VM must not fail the import,
  // which would destroy the VM
  async #startVm({ metadata, vm }) {
    const xapi = vm.$xapi
    try {
      await Task.run({ properties: { name: 'starting the VM' } }, () => xapi.call('VM.start', vm.$ref, false, false))
    } catch (error) {
      warn('failed to start the imported VM', { error, vmId: vm.uuid, sourceVmId: metadata.vmId })
      Task.warning(`the VM could not be started: ${error.message}`)
    }
  }

  // starts a docked guest and follows its first boot, which does not fail the import either
  async #startDockedVm({ metadata, reports, vm }) {
    const xapi = vm.$xapi
    try {
      await Task.run({ properties: { name: 'first boot on XCP-ng' } }, () =>
        firstBootOfDockedVm({ xapi, vmRef: vm.$ref, metadata, reports })
      )
    } catch (error) {
      warn('the first boot of the docked guest failed', { error, vmId: vm.uuid, sourceVmId: metadata.vmId })
      Task.warning(withFirstBootHint(`the first boot on XCP-ng failed: ${error.message}`, reports))
    }
  }

  @decorateWith(deferrable)
  async migrationfromEsxi(
    $defer,
    {
      host,
      user,
      password,
      sslVerify,
      sr: srId,
      network: networkId,
      // optional overrides of `sr` by disk node (e.g. `scsi0:0`) and of `network` by NIC device key
      disks: srIdsByNode = {},
      nics: networkIdsByNic = {},
      vm: vmId,
      stopSource,
      template: templateId,
      // prepare the guest to boot on XCP-ng with the docking ISO, once the import is complete. Off by default
      docking = false,
      // start the VM once the import is complete, and follow the first boot of a docked guest. Off by default
      startVm = false,
      // how the disks are read: `vectura`, from this machine, or `satellite`, through a VM of the source
      // which is deployed when none can read them. A satellite which fails does not fall back on vectura
      transport = 'vectura',
      // `network`: the port group a deployed satellite is connected to, which must be reachable from here
      satellite: { network: satelliteNetwork } = {},
    }
  ) {
    if (transport !== 'vectura' && transport !== 'satellite') {
      // REST validates the body, this is for the other callers: an unknown transport must not
      // silently read through vectura
      const error = new Error(`unknown transport ${transport}, expected vectura or satellite`)
      error.code = 'UNKNOWN_TRANSPORT'
      error.transport = transport
      throw error
    }
    const app = this._app
    const esxiDisposable = await this.#connectToEsxi(host, user, password, sslVerify)
    const esxi = esxiDisposable.value
    // every transfer is awaited below, nothing is left reading from the host when this returns.
    // `dispose` reads `this`: it cannot be detached from its disposable
    $defer(() => esxiDisposable.dispose())
    const sr = app.getXapiObject(srId)
    const template = app.getXapiObject(templateId)
    const xapi = sr.$xapi

    let metadata = await Task.run({ properties: { name: 'get metadata' } }, async () => {
      return esxi.getTransferableVmMetadata(vmId)
    })
    // before anything is done on either side: a mapping which cannot be applied would import the
    // device to the default destination
    assertKnownDevices(metadata, { srIdsByNode, networkIdsByNic, vmId })
    if (docking) {
      // a docking which cannot run would only be known once the disks are transferred
      findDockingIso(xapi, { sourceVmId: vmId })
    }
    const { srsByNode, network, networksByNic } = resolveDestinations(app, {
      sr,
      srId,
      networkId,
      srIdsByNode,
      networkIdsByNic,
      vmId,
    })

    // the change tracking of the host gives the blocks to read: every block the disk uses for the
    // full pass, powered off or not, and what changed since the snapshot for the delta pass. Without
    // it, a full pass reads the unallocated blocks too
    let isChangeTrackingEnabled = false
    let isChangeTrackingNew = false
    try {
      isChangeTrackingNew = await Task.run({ properties: { name: 'enabling change tracking' } }, () =>
        esxi.enableChangeTracking(vmId)
      )
      isChangeTrackingEnabled = true
    } catch (error) {
      // not fatal: the disks are read to find their blocks
      warn('failed to enable the change tracking on the source', { error, vmId })
      Task.warning(`the change tracking could not be enabled on the source: ${error.message}`)
    }

    const isRunning = metadata.powerState !== 'poweredOff'
    // a running VM is only read up to a snapshot
    const isSnapshotRequired = isRunning && !metadata.snapshots?.current
    // tracking only starts with the next snapshot: before it the host has no tracking file to answer
    // from, and an existing snapshot carries no changeId. This is checked on the source rather than
    // deduced from this run turning the tracking on: a previous run may have turned it on, then failed
    // before its snapshot. A partial import made from a snapshot without changeId is not resumed on
    // purpose: its delta can only be read from a COWD extent, which ESXi 7 and later no longer write,
    // the transfer starts over
    let isSnapshotUseful = isChangeTrackingNew
    if (isChangeTrackingEnabled && !isChangeTrackingNew && !isSnapshotRequired) {
      isSnapshotUseful = await esxi.isChangeTrackingReady(vmId, { signal: Task.abortSignal }).then(
        isReady => !isReady,
        error => {
          Task.abortSignal?.throwIfAborted()
          // not fatal: a snapshot which turns out useless costs less than a transfer without tracking
          warn('failed to check the change tracking of the source', { error, vmId })
          return true
        }
      )
    }

    if (isSnapshotRequired || isSnapshotUseful) {
      let snapshotTaskInfo
      try {
        snapshotTaskInfo = await Task.run({ properties: { name: 'taking a snapshot of the source VM' } }, () => {
          return esxi.snapshot(vmId, '[V2V] migration to XCP-ng', 'created automatically during migration')
        })
      } catch (error) {
        if (isSnapshotRequired) {
          throw error
        }
        Task.abortSignal?.throwIfAborted()
        // not fatal, like the change tracking it would have started
        warn('failed to snapshot the source to start its change tracking', { error, vmId })
        Task.warning(`the source could not be snapshotted to start its change tracking: ${error.message}`)
      }

      const snapshotId = snapshotTaskInfo?.result?.$value
      if (!isRunning && snapshotId !== undefined) {
        // only taken to start the tracking, which outlives it: a powered off VM is read as it is,
        // nothing would ever remove this snapshot from the source
        await Task.run({ properties: { name: 'removing the snapshot of the source VM' } }, () =>
          esxi.removeSnapshot(snapshotId)
        ).catch(error => {
          Task.abortSignal?.throwIfAborted()
          // not fatal: the import reads the chain of the disks, this snapshot included
          warn('failed to remove the snapshot which started the change tracking', { error, snapshotId, vmId })
          Task.warning(`the snapshot ${snapshotId} could not be removed from the source: ${error.message}`)
        })
      }

      if (snapshotTaskInfo !== undefined) {
        metadata = await Task.run({ properties: { name: 'updating metadata after taking a snapshot' } }, () =>
          esxi.getTransferableVmMetadata(vmId)
        )
      }
    }
    Task.abortSignal?.throwIfAborted()
    // the moref of a VM is only unique within its vCenter
    const sourceId = getSourceId(esxi.instanceUuid, host)
    const mountDisk =
      transport === 'satellite'
        ? await this.#findSatellite({ esxi, metadata, network: satelliteNetwork, sourceId })
        : undefined
    Task.abortSignal?.throwIfAborted()
    const vm = await this.#createVmAndNetworks($defer, { metadata, network, networksByNic, template, xapi })
    Task.abortSignal?.throwIfAborted()
    await xapi.barrier()
    await this.#importDisks($defer, { esxi, metadata, mountDisk, sourceId, stopSource, vm, sr, srsByNode, vmId })
    Task.abortSignal?.throwIfAborted()
    const isComplete = stopSource || metadata.powerState === 'poweredOff'
    // the guest is only docked, and the VM only started, once the import is complete
    if (!isComplete && (docking || startVm)) {
      Task.info('the import is partial: the guest is neither docked nor started until an import completes it')
    }
    const isDocking = docking && isComplete
    const isStarting = startVm && isComplete
    /** @type {DockedGuest | UndockedGuest | undefined} undefined when no docking is run */
    let dockingOutcome
    if (isDocking) {
      // the VM is started once docked, XO follows its first boot and does its reboots
      dockingOutcome = await this.#dockVm({ followFirstBoot: isStarting, metadata, vm })
    }
    Task.abortSignal?.throwIfAborted()
    await Task.run({ properties: { name: 'Finishing transfer' } }, async () => {
      // remove the importing in label
      await vm.set_name_label(metadata.name_label)

      // remove lock on start if the VM has been completly imported
      if (isComplete) {
        await asyncMapSettled(['start', 'start_on'], op => vm.update_blocked_operations(op, null))
      }
    })

    if (!isStarting) {
      if (dockingOutcome?.isDocked && metadata.firmware === 'uefi' && metadata.secureBoot) {
        // the docking disabled it, the first boot would have enabled it again
        Task.warning('Secure Boot was enabled on the source: enable it again once the VM has booted')
      }
    } else if (dockingOutcome === undefined) {
      await this.#startVm({ metadata, vm })
    } else if (dockingOutcome.isDocked) {
      await this.#startDockedVm({ metadata, reports: dockingOutcome.reports, vm })
    } else {
      Task.warning('the VM is not started: its guest could not be docked')
    }

    return vm.uuid
  }

  async checkEsxiDependencies() {
    return checkDependencies()
  }

  async exportEsxiDisk({ disk: diskId, format, host, user, password, vm: vmId }) {
    const esxiDisposable = await this.#connectToEsxi(host, user, password, false)
    const esxi = esxiDisposable.value
    let disk
    try {
      const metadata = await Task.run({ properties: { name: `get metadata of ${vmId}` } }, () => {
        return esxi.getTransferableVmMetadata(vmId)
      })

      const { disks, powerState, snapshots } = metadata

      const isRunning = powerState !== 'poweredOff'

      const chainsByNodes = await Task.run(
        { properties: { name: `build disks and snapshots chains for ${vmId}` } },
        () => {
          return buildDiskChainByNode(disks, snapshots)
        }
      )

      if (!diskId) {
        throw new Error(`No diskId provided, detected : ${Object.keys(chainsByNodes).join(',')}`)
      }
      if (!chainsByNodes[diskId]) {
        throw new Error(`disk ${diskId} is not in the migrable disks : ${Object.keys(chainsByNodes).join(',')}`)
      }
      const chain = chainsByNodes[diskId]
      if (isRunning) {
        if (chain.length < 2) {
          throw new Error(`Can't migrate any data from a running VM without a snapshot`)
        }
        chain.pop() // remove the active disk
      }
      disk = chain.pop()
    } catch (error) {
      // no transfer has started to release the session once done
      await esxiDisposable.dispose()
      throw error
    }
    const stream = new PassThrough()
    // the transfer outlives this call, so the session cannot be released before the stream is done
    importStream({ esxi, disk, vmId, format }, source => {
      stream.length = source.length
      source.pipe(stream)
      return new Promise((resolve, reject) => {
        finished(source, { writable: false }, error => {
          error ? reject(error) : resolve()
        })
        finished(stream, { readable: false }, error => {
          error ? reject(error) : resolve()
        })
      })
    })
      .catch(error => {
        // rethrowing was an unhandled rejection: nothing awaits this promise. Whoever reads the
        // stream is the one which has to learn about the failure
        warn('error while reading the disk from esxi', { diskId, error, vmId })
        stream.destroy(error)
      })
      // `dispose` reads `this`: it cannot be detached from its disposable
      .finally(() => esxiDisposable.dispose())
    return stream
  }

  async importEsxiDiskToSr({
    disk,
    format = VDI_FORMAT_VHD,
    host,
    user,
    password,
    sslVerify = true,
    sr: srId,
    vm: vmId,
  }) {
    const sr = this._app.getXapiObject(srId)
    const stream = await this.exportEsxiDisk({ disk, format, host, user, password, vm: vmId })
    const vdiRef = await sr.$importVdi(stream, { format, name_label: `[ESXI] ${vmId} / ${disk}` })
    return sr.$xapi.getObject(vdiRef).uuid
  }
}
