import type { XenApiVm } from '@/libs/xen-api/xen-api.types.ts'
import { getDiskVdiRefs, getVdisTotalSize, getVmIpAddresses, getVmVcpus } from '@/modules/vm/utils/vm.util.ts'
import { useVbdStore } from '@/stores/xen-api/vbd.store.ts'
import { useVdiStore } from '@/stores/xen-api/vdi.store.ts'
import { useVmGuestMetricsStore } from '@/stores/xen-api/vm-guest-metrics.store.ts'
import { useVmMetricsStore } from '@/stores/xen-api/vm-metrics.store.ts'
import { toComputed } from '@core/utils/to-computed.util.ts'
import { computed, type MaybeRefOrGetter } from 'vue'

export interface VmFilterableData extends XenApiVm {
  ipAddresses: string[]
  vcpus: number
  ramSize: number
  diskSpaceSize: number
}

export function useVmEnhancedData(rawVms: MaybeRefOrGetter<XenApiVm[]>) {
  const vms = toComputed(rawVms)

  const { getByOpaqueRef: getVmMetrics } = useVmMetricsStore().subscribe()
  const { getByOpaqueRef: getGuestMetrics } = useVmGuestMetricsStore().subscribe()
  const { getByOpaqueRefs: getVbds } = useVbdStore().subscribe()
  const { getByOpaqueRefs: getVdis } = useVdiStore().subscribe()

  const filterableVms = computed(() =>
    vms.value.map((vm): VmFilterableData => {
      const guestMetrics = getGuestMetrics(vm.guest_metrics)

      return {
        ...vm,
        ipAddresses: getVmIpAddresses(guestMetrics),
        vcpus: getVmVcpus(vm, getVmMetrics(vm.metrics), guestMetrics),
        ramSize: vm.memory_dynamic_max,
        diskSpaceSize: getVdisTotalSize(getVdis(getDiskVdiRefs(getVbds(vm.VBDs)))),
      }
    })
  )

  return {
    filterableVms,
  }
}
