import useFetchStats, { type GetStats } from '@/composables/fetch-stats.composable.ts'
import { useRegisteredObjects } from '@/composables/registered-objects.composable.ts'
import type { XenApiHost, XenApiVm } from '@/libs/xen-api/xen-api.types.ts'
import type { XapiHostStatsRaw, XapiStatsGranularity, XapiVmStatsRaw } from '@vates/types/common'
import { computed, type MaybeRefOrGetter, toValue } from 'vue'

export function useObjectStats<
  T extends XenApiHost | XenApiVm,
  S extends XapiHostStatsRaw | XapiVmStatsRaw = T extends XenApiHost ? XapiHostStatsRaw : XapiVmStatsRaw,
>(
  getStats: GetStats<T, S>,
  object: MaybeRefOrGetter<T | undefined>,
  granularity: MaybeRefOrGetter<XapiStatsGranularity>
) {
  const fetchedStats = useFetchStats<T, S>(getStats, granularity)

  useRegisteredObjects(() => {
    const value = toValue(object)

    return value === undefined ? [] : [value]
  }, fetchedStats)

  return {
    response: computed(() => fetchedStats.stats.value[0]?.response),
    hasError: computed(() => fetchedStats.stats.value[0]?.hasError === true),
    timestampStart: fetchedStats.timestampStart,
  }
}
