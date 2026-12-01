import useFetchStats, { type GetStats } from '@/composables/fetch-stats.composable.ts'
import type { XenApiHost, XenApiVm } from '@/libs/xen-api/xen-api.types.ts'
import type { XapiHostStatsRaw, XapiStatsGranularity, XapiVmStatsRaw } from '@vates/types/common'
import { computed } from 'vue'

// Polls the stats of a single host or VM. The object and the granularity are fixed: the caller must be re-mounted to
// change them
export function useObjectStats<
  T extends XenApiHost | XenApiVm,
  S extends XapiHostStatsRaw | XapiVmStatsRaw = T extends XenApiHost ? XapiHostStatsRaw : XapiVmStatsRaw,
>(getStats: GetStats<T, S>, object: T, granularity: XapiStatsGranularity) {
  const { stats, register } = useFetchStats<T, S>(getStats, granularity)

  register(object)

  return {
    stats: computed(() => stats.value[0]?.response),
    hasError: computed(() => stats.value[0]?.hasError === true),
  }
}
