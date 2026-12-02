import { VM_POWER_STATE } from '@/libs/xen-api/xen-api.enums.ts'
import type XenApi from '@/libs/xen-api/xen-api.ts'
import type { XenApiError, XenApiVbd, XenApiVdi, XenApiVm } from '@/libs/xen-api/xen-api.types.ts'
import type { MaybeArray } from '@core/types/utility.type.ts'
import { toArray } from '@core/utils/to-array.utils.ts'
import { VBD_MODE, VBD_TYPE } from '@vates/types/common'

export function createVbdOperations(xenApi: XenApi) {
  type VmRefs = MaybeArray<XenApiVm['$ref']>

  type VmRef = XenApiVm['$ref']

  type VbdRefs = MaybeArray<XenApiVbd['$ref']>

  type VdiRef = XenApiVdi['$ref']

  type VbdCreateParams = {
    vmRefs: VmRefs
    vdiRef: VdiRef
    userdevice?: string
    bootable?: boolean
    mode?: VBD_MODE
    type?: VBD_TYPE
    empty?: boolean
    other_config?: Record<string, any>
    qos_algorithm_params?: Record<string, any>
    qos_algorithm_type?: string
  }

  async function findUserDevice(device: string | undefined, vmRef: VmRef, type: VBD_TYPE) {
    if (device) {
      return device
    }

    const [allowedDevices] = await xenApi.vm.getAllowedVbdDevices(vmRef)

    if (allowedDevices.length === 0) {
      throw new Error('no allowed VBD devices')
    }

    if (type === VBD_TYPE.CD) {
      // Choose position 3 if allowed.
      return allowedDevices.includes('3') ? '3' : allowedDevices[0]
    } else {
      const device = allowedDevices.shift()

      // Avoid userdevice 3 if possible.
      if (device === '3' && allowedDevices.length > 1) {
        return allowedDevices[1]
      }

      return device
    }
  }

  return {
    create: async (params: VbdCreateParams) => {
      const {
        vmRefs,
        vdiRef,
        userdevice: initialUserdevice,
        bootable = false,
        type = VBD_TYPE.DISK,
        mode = type === VBD_TYPE.DISK ? VBD_MODE.RW : VBD_MODE.RO,
        empty = false,
        other_config = {},
        qos_algorithm_params = {},
        qos_algorithm_type = '',
      } = params

      return Promise.all<XenApiVbd['$ref']>(
        toArray(vmRefs).map(async vmRef => {
          const userdevice = initialUserdevice ?? (await findUserDevice(initialUserdevice, vmRef, type))

          const vbdRecord = {
            VM: vmRef,
            VDI: vdiRef,
            userdevice,
            bootable,
            mode,
            type,
            empty,
            other_config,
            qos_algorithm_params,
            qos_algorithm_type,
          }

          const vbdRef = await xenApi.call<XenApiVbd['$ref']>('VBD.create', [vbdRecord])

          // A failed plug does not fail the creation: the VBD can be connected later
          const powerState = await xenApi.call<VM_POWER_STATE>('VM.get_power_state', [vmRef])

          if (powerState === VM_POWER_STATE.RUNNING || powerState === VM_POWER_STATE.PAUSED) {
            await xenApi.call('VBD.plug', [vbdRef]).catch(error => console.warn('Failed to plug the new VBD:', error))
          }

          return vbdRef
        })
      )
    },

    delete: (vbdRefs: VbdRefs) => Promise.all(toArray(vbdRefs).map(vbdRef => xenApi.call('VBD.destroy', [vbdRef]))),

    insert: (vbdRefs: VbdRefs, vdiRef: VdiRef) =>
      Promise.all(toArray(vbdRefs).map(vbdRef => xenApi.call('VBD.insert', [vbdRef, vdiRef]))),

    plug: (vbdRefs: VbdRefs) => Promise.all(toArray(vbdRefs).map(vbdRef => xenApi.call('VBD.plug', [vbdRef]))),

    unplug: (vbdRefs: VbdRefs) =>
      Promise.all(
        toArray(vbdRefs).map(async vbdRef => {
          try {
            await xenApi.call('VBD.unplug_force', [vbdRef])
          } catch (error) {
            if ((error as XenApiError).message !== 'VBD_NOT_UNPLUGGABLE') {
              throw error
            }

            await xenApi.call('VBD.set_unpluggable', [vbdRef, true])
            await xenApi.call('VBD.unplug_force', [vbdRef])
          }
        })
      ),

    setBootable: (vbdRefs: VbdRefs, bootable: boolean) =>
      Promise.all(toArray(vbdRefs).map(vbdRef => xenApi.call('VBD.set_bootable', [vbdRef, bootable]))),
  }
}
