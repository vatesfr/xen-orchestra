import groupBy from 'lodash/groupBy.js'
import ignoreErrors from 'promise-toolbox/ignoreErrors'
import { asyncMap } from '@xen-orchestra/async-map'
import { compareVersions } from 'compare-versions'
import { defer } from 'golike-defer'
import { limitConcurrency } from 'limit-concurrency-decorator'
import { Task } from '@vates/task'

import { abortableMap } from './_abortableMap.mjs'
import { createVif } from './_createVif.mjs'
import pick from 'lodash/pick.js'
import { BASE_DELTA_VDI, CONTENT_KEY, COPY_OF, VM_UUID } from './_otherConfig.mjs'

import { VHD_MAX_SIZE, XapiDiskSource } from '@xen-orchestra/xapi'
import { toVhdStream } from 'vhd-lib/disk-consumer/index.mjs'
import { toQcow2Stream } from '@xen-orchestra/qcow2'

const ensureArray = value => (value === undefined ? [] : Array.isArray(value) ? value : [value])

// The dynamic memory range MUST respect this inequality at any moment: static_min <= dynamic_min <= dynamic_max <= static_max.
// VM.set_memory_limits sets all four fields atomically, so there is no intermediate state for XAPI to reject
export async function updateMemoryFields(xapi, targetVm, vmRecord) {
  const staticMin = vmRecord.memory_static_min ?? targetVm.memory_static_min
  const staticMax = vmRecord.memory_static_max ?? targetVm.memory_static_max
  const dynamicMin = vmRecord.memory_dynamic_min ?? targetVm.memory_dynamic_min
  const dynamicMax = vmRecord.memory_dynamic_max ?? targetVm.memory_dynamic_max

  await xapi.call('VM.set_memory_limits', targetVm.$ref, staticMin, staticMax, dynamicMin, dynamicMax)
}

// VCPUs_at_startup <= VCPUs_max MUST hold at any moment, and the two fields are set by separate calls:
// when raising, set the max first, when lowering, set the value at startup first
export async function updateVcpuFields(xapi, targetVm, vmRecord) {
  const fields = ['VCPUs_at_startup', 'VCPUs_max']
  // XAPI int64 values may be strings: compare them as numbers
  if (Number(vmRecord.VCPUs_max) > Number(targetVm.VCPUs_max)) {
    fields.reverse()
  }

  for (const field of fields) {
    if (vmRecord[field] !== undefined) {
      await xapi.setField('VM', targetVm.$ref, field, vmRecord[field])
    }
  }
}

export async function exportIncrementalVm(
  vm,
  baseVdis = {},
  { signal, nbdConcurrency = 1, preferNbd, exportFormat } = {}
) {
  // refs of VM's VDIs → base's VDIs.

  // the disks are not opened here but just before their transfer
  const disks = {}
  const vdis = {}
  const vbds = {}
  // the signal given to the callback stops the other initializations when one fails; the disks keep `signal`, which
  // must keep reaching them once the export is built
  await abortableMap(signal, vm.$VBDs, async (_initSignal, vbd) => {
    let vdi
    if (vbd.type !== 'Disk' || !(vdi = vbd.$VDI)) {
      // Ignore this VBD.
      return
    }

    vbds[vbd.$ref] = vbd

    const vdiRef = vdi.$ref
    if (vdiRef in vdis) {
      // This VDI has already been managed.
      return
    }

    // Look for a snapshot of this vdi in the base VM.
    const baseVdi = baseVdis[vdi.$snapshot_of.uuid]

    vdis[vdiRef] = {
      ...vdi,
      other_config: {
        ...vdi.other_config,
        [BASE_DELTA_VDI]: baseVdi?.uuid,
        [VM_UUID]:
          vm.$snapshot_of?.uuid ?? // vm is a snapshot
          vm.uuid, // vm is a not snapshot
      },
      $snapshot_of$uuid: vdi.$snapshot_of?.uuid,
      $SR$uuid: vdi.$SR.uuid,
    }
    disks[vdiRef] = new XapiDiskSource({
      vdiRef,
      xapi: vm.$xapi,
      baseRef: baseVdi?.$ref,
      nbdConcurrency,
      preferNbd,
      signal,
      exportFormat,
    })
  })

  const suspendVdi = vm.$suspend_VDI
  if (suspendVdi !== undefined) {
    const vdiRef = suspendVdi.$ref
    vdis[vdiRef] = {
      ...suspendVdi,
      $SR$uuid: suspendVdi.$SR.uuid,
    }
    // exportFormat is deliberately not forwarded here: the suspend image is not guest data, and
    // reading its sm_config is already known to fail on some SRs (see #getPreferedExportFormat),
    // so a test-only format override must not be able to fail a whole backup over it.
    disks[vdiRef] = new XapiDiskSource({
      vdiRef: suspendVdi.$ref,
      xapi: vm.$xapi,
      nbdConcurrency,
      preferNbd,
      signal,
    })
  }

  const vifs = {}
  vm.$VIFs.forEach(vif => {
    const network = vif.$network
    vifs[vif.$ref] = {
      ...vif,
      $network$uuid: network.uuid,
      $network$name_label: network.name_label,
      $network$VLAN: network.$PIFs[0]?.VLAN,
    }
  })

  // Get a fresh list of VM's VTPM to avoid `vm.VTPMs: [undefined]`
  const vmVtpms = await vm.$xapi.getField('VM', vm.$ref, 'VTPMs')
  const vtpms = await Promise.all(
    vmVtpms.map(async vtpmRef => {
      let content
      try {
        content = await vm.$xapi.call('VTPM.get_contents', vtpmRef)
      } catch (err) {
        console.error(err)
      }
      return content
    })
  )

  return {
    version: '1.1.0',
    vbds,
    vdis,
    vifs,
    vm: {
      ...vm,
    },
    vtpms,
    disks,
  }
}

export const importIncrementalVm = defer(async function importIncrementalVm(
  $defer,
  incrementalVm,
  sr,
  {
    signal,
    // 0 means no limit
    diskConcurrency = 0,
    // the disks of an export from XAPI are opened just before their transfer
    initDisks = false,
    newMacAddresses = false,
    targetRef = undefined,
    vmNamePrefix = '[Importing…] ',
  } = {}
) {
  const { version } = incrementalVm
  if (compareVersions(version, '1.0.0') < 0) {
    throw new Error(`Unsupported delta backup version: ${version}`)
  }

  const vmRecord = incrementalVm.vm
  const xapi = sr.$xapi

  const vdiRecords = incrementalVm.vdis

  // When targetRef is provided, update the existing VM instead of creating a new one.
  const targetVm = targetRef !== undefined ? xapi.getObjectByRef(targetRef, undefined) : undefined
  const isUpdate = targetVm !== undefined && !targetVm.is_a_snapshot && !targetVm.is_a_template

  // 0. Create suspend_VDI (only when creating a new VM).
  let suspendVdi
  if (!isUpdate) {
    if (vmRecord.suspend_VDI !== undefined && vmRecord.suspend_VDI !== 'OpaqueRef:NULL') {
      const vdi = vdiRecords[vmRecord.suspend_VDI]
      if (vdi === undefined) {
        Task.warning('Suspend VDI not available for this suspended VM', {
          vm: pick(vmRecord, 'uuid', 'name_label', 'suspend_VDI'),
        })
      } else {
        suspendVdi = await xapi.getRecord('VDI', await xapi.VDI_create(vdi))
        $defer.onFailure(() => suspendVdi.$destroy())
      }
    }
  }

  // 1. Create the VM or update the existing one.
  let vmRef
  if (isUpdate) {
    vmRef = targetRef

    await updateMemoryFields(xapi, targetVm, vmRecord)
    await updateVcpuFields(xapi, targetVm, vmRecord)

    await Promise.all([
      xapi.setFields('VM', vmRef, {
        actions_after_crash: vmRecord.actions_after_crash,
        actions_after_reboot: vmRecord.actions_after_reboot,
        actions_after_shutdown: vmRecord.actions_after_shutdown,
        domain_type: vmRecord.domain_type,
        ha_restart_priority: vmRecord.ha_restart_priority,
        has_vendor_device: vmRecord.has_vendor_device,
        HVM_boot_params: vmRecord.HVM_boot_params,
        HVM_boot_policy: vmRecord.HVM_boot_policy,
        HVM_shadow_multiplier: vmRecord.HVM_shadow_multiplier,
        name_label: vmRecord.name_label,
        name_description: vmRecord.name_description,
        order: vmRecord.order,
        other_config: vmRecord.other_config,
        platform: vmRecord.platform,
        PV_args: vmRecord.PV_args,
        PV_bootloader: vmRecord.PV_bootloader,
        PV_bootloader_args: vmRecord.PV_bootloader_args,
        PV_kernel: vmRecord.PV_kernel,
        PV_legacy_args: vmRecord.PV_legacy_args,
        PV_ramdisk: vmRecord.PV_ramdisk,
        recommendations: vmRecord.recommendations,
        shutdown_delay: vmRecord.shutdown_delay,
        start_delay: vmRecord.start_delay,
        suspend_SR: vmRecord.suspend_SR,
        tags: vmRecord.tags,
        user_version: vmRecord.user_version,
        VCPUs_params: vmRecord.VCPUs_params,
        xenstore_data: vmRecord.xenstore_data,
      }),
      targetVm.update_blocked_operations({
        start: 'Importing…',
        start_on: 'Importing…',
      }),
    ])
  } else {
    vmRef = await xapi.VM_create(
      {
        ...vmRecord,
        affinity: undefined,
        blocked_operations: {
          ...vmRecord.blocked_operations,
          start: 'Importing…',
          start_on: 'Importing…',
        },
        ha_always_run: false,
        is_a_template: false,
        name_label: vmNamePrefix + vmRecord.name_label,
      },
      {
        bios_strings: vmRecord.bios_strings,
        generateMacSeed: newMacAddresses,
        suspend_VDI: suspendVdi?.$ref,
      }
    )
    $defer.onFailure.call(xapi, 'VM_destroy', vmRef)
  }

  // 2. Delete all VBDs which may have been created by the import.
  // In update mode, also collect the VDI refs so orphaned VDIs can be destroyed after new ones are created.
  const existingVbdRefs = await xapi.getField('VM', vmRef, 'VBDs')
  const oldVdiRefs = new Set(
    isUpdate
      ? (await asyncMap(existingVbdRefs, ref => xapi.getField('VBD', ref, 'VDI'))).filter(
          ref => ref !== undefined && ref !== 'OpaqueRef:NULL'
        )
      : []
  )
  await asyncMap(existingVbdRefs, ref => ignoreErrors.call(xapi.call('VBD.destroy', ref)))

  // 3. Create VDIs & VBDs.
  const vbdRecords = incrementalVm.vbds
  const vbds = groupBy(vbdRecords, 'VDI')
  const newVdis = {}
  await asyncMap(Object.keys(vdiRecords), async vdiRef => {
    const vdi = vdiRecords[vdiRef]
    let newVdi

    const isLiveMounted = vdi.liveMountedVdiRef !== undefined
    if (isLiveMounted) {
      // the disk is served by a live mount: the VDI already exists and only has to be attached.
      // No `$defer.onFailure` destroy here, it belongs to the mount and not to this import.
      newVdi = await xapi.getRecord('VDI', vdi.liveMountedVdiRef)
    } else if (vdi.baseVdi?.$ref !== undefined) {
      if (isUpdate) {
        // In update mode, reuse the existing target VDI directly — no clone needed.
        newVdi = vdi.baseVdi
        oldVdiRefs.delete(newVdi.$ref)
      } else {
        newVdi = await xapi.getRecord('VDI', await xapi.VDI_clone(vdi.baseVdi.$ref))
        $defer.onFailure(() => newVdi.$destroy())
      }
      await newVdi.update_other_config(COPY_OF, vdi.uuid)
      if (vdi.other_config[CONTENT_KEY] !== undefined) {
        await newVdi.update_other_config(CONTENT_KEY, vdi.other_config[CONTENT_KEY])
      }
      if (vdi.virtual_size > newVdi.virtual_size) {
        await newVdi.$callAsync('resize', vdi.virtual_size)
      }
    } else if (vdiRef === vmRecord.suspend_VDI) {
      // suspendVDI has already created
      newVdi = suspendVdi
    } else {
      newVdi = await xapi.getRecord('VDI', await xapi.VDI_create(vdi))
      $defer.onFailure(() => newVdi.$destroy())
    }

    const vdiVbds = vbds[vdiRef]
    if (vdiVbds !== undefined) {
      await asyncMap(Object.values(vdiVbds), vbd =>
        xapi.VBD_create({
          ...vbd,
          // an uncached live mount serves its disk read only: attach it as such, instead of letting
          // the guest discover it through I/O errors on its first write
          mode: isLiveMounted && vdi.liveMountedReadOnly ? 'RO' : vbd.mode,
          VDI: newVdi.$ref,
          VM: vmRef,
        })
      )
    }

    newVdis[vdiRef] = newVdi
  })

  // 3.5. Destroy old VDIs that are no longer attached to the VM.
  // Some storage backends refuse to destroy a VDI that still has snapshot children.
  // Log it and leave it for later cleanup.
  await asyncMap([...oldVdiRefs], ref =>
    xapi.call('VDI.destroy', ref).catch(error =>
      Task.warning('failed to destroy orphaned VDI', {
        vdi: xapi.getObject(ref, undefined)?.uuid ?? ref,
        error,
      })
    )
  )

  // 4. For updates, destroy existing VIFs before recreating them.
  if (isUpdate) {
    await asyncMap(await xapi.getField('VM', vmRef, 'VIFs'), ref => ignoreErrors.call(xapi.call('VIF.destroy', ref)))
  }

  const networksByNameLabelByVlan = {}
  let defaultNetwork
  Object.values(xapi.objects.all).forEach(object => {
    if (object.$type === 'network') {
      const pif = object.$PIFs[0]
      if (pif === undefined) {
        // ignore network
        return
      }
      const vlan = pif.VLAN
      const networksByNameLabel = networksByNameLabelByVlan[vlan] || (networksByNameLabelByVlan[vlan] = {})
      defaultNetwork = networksByNameLabel[object.name_label] = object
    }
  })

  const { disks } = incrementalVm
  const importDiskContent = limitConcurrency(diskConcurrency)(async (signal, id) => {
    // another disk may have failed while this one was waiting for its turn
    if (signal.aborted) {
      // release the forks
      await Promise.all(ensureArray(disks[id]).map(disk => disk?.close()))
      signal.throwIfAborted()
    }

    const vdi = newVdis[id]
    for (const disk of ensureArray(disks[id])) {
      if (disk === null) {
        // we restore a backup and reuse completely a local snapshot
        continue
      }
      await xapi.setField('VDI', vdi.$ref, 'name_label', `[Importing] ${vdiRecords[id].name_label}`)

      if (initDisks) {
        await disk.init()
      }

      let stream, format
      if (vdi.virtual_size > VHD_MAX_SIZE) {
        stream = await toQcow2Stream(disk)
        format = 'qcow2'
      } else {
        stream = await toVhdStream(disk)
        format = 'vhd'
      }

      await vdi.$importContent(stream, { signal, format })

      await xapi.setField('VDI', vdi.$ref, 'name_label', vdiRecords[id].name_label)
    }
  })
  await Promise.all([
    // Import VDI contents.
    //
    // in the same order as the other writers sharing the same disks: they all wait for each other at each block
    abortableMap(signal, Object.keys(vdiRecords), importDiskContent),

    // Create VIFs.
    asyncMap(Object.values(incrementalVm.vifs), async vif => {
      let network = vif.$network$uuid && xapi.getObjectByUuid(vif.$network$uuid, undefined)

      if (network === undefined) {
        const { $network$VLAN: vlan = -1 } = vif
        const networksByNameLabel = networksByNameLabelByVlan[vlan]
        if (networksByNameLabel !== undefined) {
          network = networksByNameLabel[vif.$network$name_label]
          if (network === undefined) {
            network = networksByNameLabel[Object.keys(networksByNameLabel)[0]]
          }
        } else {
          network = defaultNetwork
        }
      }

      if (network) {
        return createVif({ xapi, vif, network, vmRef, newMacAddresses })
      }
    }),
  ])

  // recreate vtpm (note there is normally only one VTPM per VM at most)
  const existingVtpmRefs = await xapi.getField('VM', vmRef, 'VTPMs')
  for (const vtpmRef of existingVtpmRefs ?? []) {
    await xapi.call('VTPM_destroy', vtpmRef)
  }
  for (const contents of incrementalVm.vtpms ?? []) {
    await xapi.VTPM_create({ VM: vmRef, contents })
  }

  const vm = await xapi.getRecord('VM', vmRef)
  await Promise.all([
    vmRecord.ha_always_run && xapi.setField('VM', vmRef, 'ha_always_run', true),
    xapi.setField('VM', vmRef, 'name_label', vmRecord.name_label),
    // correctly unlock the VM and reapply the target blocked operations
    vm.update_blocked_operations({
      start: null,
      start_on: null,
      ...vmRecord.blocked_operations,
    }),
  ])

  return vmRef
})
