import { type VM_COMPRESSION_TYPE, VM_OPERATION, VM_POWER_STATE } from '@/libs/xen-api/xen-api.enums.ts'
import type XenApi from '@/libs/xen-api/xen-api.ts'
import type { XenApiHost, XenApiSr, XenApiVbd, XenApiVdi, XenApiVm } from '@/libs/xen-api/xen-api.types.ts'
import type { MaybeArray } from '@core/types/utility.type.ts'
import { toArray } from '@core/utils/to-array.utils.ts'
import { OPAQUE_REF, type OPAQUE_REF_NULL, VBD_TYPE } from '@vates/types/common'

export function createVmOperations(xenApi: XenApi) {
  type VmRef = XenApiVm['$ref']

  type VmRefs = MaybeArray<VmRef>

  type VdiRef = XenApiVdi['$ref']

  type HostRef = XenApiHost['$ref']

  type VmRefsWithPowerState = Record<XenApiVm['$ref'], XenApiVm['power_state']>

  type VmRefsWithNameLabel = Record<XenApiVm['$ref'], string>

  const setOtherConfig = (vmRefs: VmRefs, key: string, value: unknown) =>
    Promise.all(
      toArray(vmRefs).map(async vmRef => {
        await xenApi.call('VM.remove_from_other_config', [vmRef, key])
        if (value != null) {
          await xenApi.call('VM.add_to_other_config', [vmRef, key, typeof value === 'boolean' ? String(value) : value])
        }
      })
    )

  async function getDiskRefs(vbdRefs: XenApiVbd['$ref'][]) {
    const vbds = await Promise.all(
      vbdRefs.map(vbdRef => xenApi.call<Pick<XenApiVbd, 'type' | 'VDI'>>('VBD.get_record', [vbdRef]))
    )

    const diskRefs = vbds.filter(vbd => vbd.type === VBD_TYPE.DISK && vbd.VDI !== OPAQUE_REF.EMPTY).map(vbd => vbd.VDI)

    return [...new Set(diskRefs)]
  }

  async function isDiskAttachedToAnotherVm(vdiRef: VdiRef, vmRef: VmRef) {
    const vbdRefs = await xenApi.getField<XenApiVbd['$ref'][]>('VDI', vdiRef, 'VBDs')

    for (const vbdRef of vbdRefs) {
      const otherVmRef = await xenApi.getField<VmRef>('VBD', vbdRef, 'VM')

      if (otherVmRef !== vmRef && !(await xenApi.getField<boolean>('VM', otherVmRef, 'is_control_domain'))) {
        return true
      }
    }

    return false
  }

  /**
   * Adapted from `VM_destroy` in `@xen-orchestra/xapi/vm.mjs`.
   *
   * @see https://github.com/vatesfr/xen-orchestra/blob/master/@xen-orchestra/xapi/vm.mjs
   */
  async function destroyVm(vmRef: VmRef, deleteDisks: boolean): Promise<void> {
    const vm = await xenApi.call<Pick<XenApiVm, 'blocked_operations' | 'power_state' | 'snapshots' | 'VBDs'>>(
      'VM.get_record',
      [vmRef]
    )

    if (vm.blocked_operations[VM_OPERATION.DESTROY] !== undefined) {
      throw new Error('VM deletion is blocked')
    }

    if (vm.power_state !== VM_POWER_STATE.HALTED) {
      await xenApi.call('VM.hard_shutdown', [vmRef])
    }

    const diskRefs = deleteDisks ? await getDiskRefs(vm.VBDs) : []

    await xenApi.call('VM.destroy', [vmRef])

    await Promise.all([
      ...vm.snapshots.map(snapshotRef =>
        destroyVm(snapshotRef, deleteDisks).catch(error =>
          console.warn('Failed to destroy snapshot', { error, snapshotRef, vmRef })
        )
      ),
      ...diskRefs.map(async vdiRef => {
        try {
          if (!(await isDiskAttachedToAnotherVm(vdiRef, vmRef))) {
            await xenApi.call('VDI.destroy', [vdiRef])
          }
        } catch (error) {
          console.warn('Failed to destroy VDI', { error, vdiRef, vmRef })
        }
      }),
    ])
  }

  return {
    clone: (vmRefsToClone: VmRefsWithNameLabel) => {
      const vmRefs = Object.keys(vmRefsToClone) as XenApiVm['$ref'][]

      return Promise.all<XenApiVm['$ref']>(vmRefs.map(vmRef => xenApi.call('VM.clone', [vmRef, vmRefsToClone[vmRef]])))
    },

    copy: (vmRefsToCopy: VmRefsWithNameLabel, srRef?: XenApiSr['$ref']) => {
      const vmRefs = Object.keys(vmRefsToCopy) as XenApiVm['$ref'][]

      return Promise.all<XenApiVm['$ref']>(
        vmRefs.map(vmRef => xenApi.call('VM.copy', [vmRef, vmRefsToCopy[vmRef], srRef ?? '']))
      )
    },

    delete: (vmRefs: VmRefs, { deleteDisks = false }: { deleteDisks?: boolean } = {}) =>
      Promise.all(toArray(vmRefs).map(vmRef => destroyVm(vmRef, deleteDisks))),

    export: async (vmRefs: VmRefs, compression: VM_COMPRESSION_TYPE) => {
      const blockedUrls: URL[] = []

      toArray(vmRefs).forEach(vmRef => {
        const url = new URL(xenApi.hostUrl)
        url.pathname = '/export/'
        url.search = new URLSearchParams({
          session_id: xenApi.sessionId!,
          ref: vmRef,
          use_compression: compression,
        }).toString()

        const openedWindow = window.open(url.href, '_blank')

        if (openedWindow === null) {
          blockedUrls.push(url)
        }
      })

      return { blockedUrls }
    },

    getAllowedVbdDevices: (vmRefs: VmRefs): Promise<string[][]> =>
      Promise.all(toArray(vmRefs).map(vmRef => xenApi.call<string[]>('VM.get_allowed_VBD_devices', [vmRef]))),

    getAllowedVifDevices: (vmRefs: VmRefs): Promise<string[][]> =>
      Promise.all(toArray(vmRefs).map(vmRef => xenApi.call<string[]>('VM.get_allowed_VIF_devices', [vmRef]))),

    migrate: (vmRefs: VmRefs, destinationHostRef: HostRef) =>
      Promise.all(
        toArray(vmRefs).map(vmRef => xenApi.call('VM.pool_migrate', [vmRef, destinationHostRef, { force: 'false' }]))
      ),

    pause: (vmRefs: VmRefs) => Promise.all(toArray(vmRefs).map(vmRef => xenApi.call('VM.pause', [vmRef]))),

    provision: (vmRefs: VmRefs) => Promise.all(toArray(vmRefs).map(vmRef => xenApi.call('VM.provision', [vmRef]))),

    reboot: (vmRefs: VmRefs, force = false) =>
      Promise.all(toArray(vmRefs).map(vmRef => xenApi.call(`VM.${force ? 'hard' : 'clean'}_reboot`, [vmRef]))),

    removeFromOtherConfig: (vmRefs: VmRefs, key: string) =>
      Promise.all(toArray(vmRefs).map(vmRef => xenApi.call('VM.remove_from_other_config', [vmRef, key]))),

    resume: (vmRefsWithPowerState: VmRefsWithPowerState) => {
      const vmRefs = Object.keys(vmRefsWithPowerState) as XenApiVm['$ref'][]
      return Promise.all(
        vmRefs.map(vmRef => {
          if (vmRefsWithPowerState[vmRef] === 'Suspended') {
            return xenApi.call('VM.resume', [vmRef, false, false])
          }
          return xenApi.call('VM.unpause', [vmRef])
        })
      )
    },

    setAffinityHost: (vmRefs: VmRefs, hostRef: HostRef | OPAQUE_REF_NULL) =>
      Promise.all(toArray(vmRefs).map(vmRef => xenApi.call('VM.set_affinity', [vmRef, hostRef]))),

    setAutoPowerOn: (vmRef: XenApiVm['$ref'], value: boolean) => setOtherConfig(vmRef, 'auto_poweron', value),

    setCopyBiosString: (vmRefs: VmRefs, hostRef: XenApiHost['$ref']) =>
      Promise.all(toArray(vmRefs).map(vmRef => xenApi.call('VM.set_copy_bios_string', [vmRef, hostRef]))),

    // XAPI may re-add `cores-per-socket` between `remove_from_platform` and `add_to_platform` (e.g. when setting the
    // VCPUs), which fails with `MAP_DUPLICATE_KEY`, so the whole `platform` map is replaced instead, like xen-api does:
    // https://github.com/vatesfr/xen-orchestra/blob/493aa7f15d51f60e34d0f76db2b033ccfc56737b/packages/xen-api/index.mjs#L542-L549
    setCoresPerSocket: async (vmRef: XenApiVm['$ref'], coresPerSocket: number | null) => {
      const platform = await xenApi.getField<XenApiVm['platform']>('VM', vmRef, 'platform')

      if (coresPerSocket === null) {
        delete platform['cores-per-socket']
      } else {
        platform['cores-per-socket'] = String(coresPerSocket)
      }

      await xenApi.call('VM.set_platform', [vmRef, platform])
    },

    setCpuMask: (vmRefs: VmRefs, mask: string[] | null) =>
      Promise.all(
        toArray(vmRefs).map(vmRef => xenApi.call('VM.set_VCPUs_params', [vmRef, 'mask', mask?.join(',') ?? '']))
      ),

    setCpuWeight: (vmRefs: VmRefs, weight: number | null) =>
      Promise.all(
        toArray(vmRefs).map(vmRef => xenApi.call('VM.set_VCPUs_params', [vmRef, 'weight', weight?.toString() ?? '']))
      ),

    setHvmBootFirmware: async (vmRef: XenApiVm['$ref'], firmware: string) => {
      await Promise.all([
        xenApi.call('VM.remove_from_HVM_boot_params', [vmRef, 'firmware']),
        xenApi.call('VM.remove_from_platform', [vmRef, 'device-model']),
      ])
      await Promise.all([
        xenApi.call('VM.add_to_HVM_boot_params', [vmRef, 'firmware', firmware]),
        xenApi.call('VM.add_to_platform', [
          vmRef,
          'device-model',
          'qemu-upstream-' + (firmware === 'uefi' ? 'uefi' : 'compact'),
        ]),
      ])
    },

    setMemory: (vmRefs: VmRefs, count: number) =>
      Promise.all(toArray(vmRefs).map(vmRef => xenApi.call('VM.set_memory', [vmRef, count]))),

    setMemoryDynamicMax: (vmRefs: VmRefs, max: number) =>
      Promise.all(
        toArray(vmRefs).map(vmRef =>
          xenApi.call('VM.set_memory_limits', [vmRef, 'memory_static_min', String(max), String(max), String(max)])
        )
      ),

    setMemoryDynamicMin: (vmRefs: VmRefs, dynamicMin: number) =>
      Promise.all(toArray(vmRefs).map(vmRef => xenApi.call('VM.set_memory_dynamic_min', [vmRef, String(dynamicMin)]))),

    setMemoryDynamicRange: (vmRefs: VmRefs, dynamicMin: number, dynamicMax: number) =>
      Promise.all(
        toArray(vmRefs).map(vmRef => xenApi.call('VM.set_memory_dynamic_range', [vmRef, dynamicMin, dynamicMax]))
      ),

    setMemoryMin: (vmRefs: XenApiVm['$ref'], memoryDynamicMin: number) =>
      Promise.all(
        toArray(vmRefs).map(vmRef => xenApi.call('VM.set_memory_dynamic_min', [vmRef, String(memoryDynamicMin)]))
      ),

    setMemoryStaticMax: (vmRefs: VmRefs, staticMax: number) =>
      Promise.all(toArray(vmRefs).map(vmRef => xenApi.call('VM.set_memory_static_max', [vmRef, String(staticMax)]))),

    setNameDescription: (vmRefs: VmRefs, nameDescription: string) =>
      Promise.all(toArray(vmRefs).map(vmRef => xenApi.call('VM.set_name_description', [vmRef, nameDescription]))),

    setNameLabel: (vmRefs: VmRefs, nameLabel: string) =>
      Promise.all(toArray(vmRefs).map(vmRef => xenApi.call('VM.set_name_label', [vmRef, nameLabel]))),

    setSecureBoot: async (vmRef: XenApiVm['$ref'], secureBoot: boolean | null) => {
      await xenApi.call('VM.remove_from_platform', [vmRef, 'secureboot'])

      if (secureBoot !== null) {
        await xenApi.call('VM.add_to_platform', [vmRef, 'secureboot', String(secureBoot)])
      }
    },

    setTags: (vmRefs: VmRefs, tags: string[]) =>
      Promise.all([Promise.all(toArray(vmRefs).map(vmRef => xenApi.call('VM.set_tags', [vmRef, tags])))]),

    setVCPUsAtStartup: (vmRefs: VmRefs, count: number) =>
      Promise.all(toArray(vmRefs).map(vmRef => xenApi.call('VM.set_VCPUs_at_startup', [vmRef, count]))),

    setVCPUsMax: (vmRefs: VmRefs, max: number) =>
      Promise.all(toArray(vmRefs).map(vmRef => xenApi.call('VM.set_VCPUs_max', [vmRef, String(max)]))),

    setVCPUsNumberLive: (vmRefs: VmRefs, count: number) =>
      Promise.all(toArray(vmRefs).map(vmRef => xenApi.call('VM.set_VCPUs_number_live', [vmRef, String(count)]))),

    setVCpuCap: (vmRefs: VmRefs, cap: number | null) =>
      Promise.all(
        toArray(vmRefs).map(vmRef => xenApi.call('VM.set_VCPUs_params', [vmRef, 'cap', cap?.toString() ?? '']))
      ),

    setVirtualizationMode: (vmRefs: XenApiVm['$ref'], virtualizationMode: 'pv' | 'hvm') => {
      if (virtualizationMode !== 'pv' && virtualizationMode !== 'hvm') {
        return Promise.reject(new Error(`The virtualization mode must be 'pv' or 'hvm'`))
      }
      return Promise.all(
        toArray(vmRefs).map(vmRef =>
          xenApi.call(virtualizationMode === 'hvm' ? 'VM.set_HVM_boot_policy' : 'VM.set_domain_type', [
            vmRef,
            virtualizationMode === 'hvm' ? 'Boot order' : '',
          ])
        )
      )
    },

    shutdown: (vmRefs: VmRefs, force = false) =>
      Promise.all(toArray(vmRefs).map(vmRef => xenApi.call(`VM.${force ? 'hard' : 'clean'}_shutdown`, [vmRef]))),

    snapshot: (vmRefsToSnapshot: VmRefsWithNameLabel) => {
      const vmRefs = Object.keys(vmRefsToSnapshot) as XenApiVm['$ref'][]
      return Promise.all(vmRefs.map(vmRef => xenApi.call('VM.snapshot', [vmRef, vmRefsToSnapshot[vmRef]])))
    },

    start: (vmRefs: VmRefs) =>
      Promise.all(toArray(vmRefs).map(vmRef => xenApi.call('VM.start', [vmRef, false, false]))),

    startOn: (vmRefs: VmRefs, hostRef: HostRef) =>
      Promise.all(toArray(vmRefs).map(vmRef => xenApi.call('VM.start_on', [vmRef, hostRef, false, false]))),

    suspend: (vmRefs: VmRefs) => Promise.all(toArray(vmRefs).map(vmRef => xenApi.call('VM.suspend', [vmRef]))),
  }
}
