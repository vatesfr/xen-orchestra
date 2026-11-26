import useFetchStats, { type GetStats } from '@/composables/fetch-stats.composable.ts'
import type { XenApiHost, XenApiVm } from '@/libs/xen-api/xen-api.types.ts'
import type { XapiHostStatsRaw, XapiStatsGranularity, XapiVmStatsRaw } from '@vates/types/common'
import { computed, type MaybeRefOrGetter, toValue, watch } from 'vue'

export function useObjectStats<
  T extends XenApiHost | XenApiVm,
  S extends XapiHostStatsRaw | XapiVmStatsRaw = T extends XenApiHost ? XapiHostStatsRaw : XapiVmStatsRaw,
>(
  getStats: GetStats<T, S>,
  object: MaybeRefOrGetter<T | undefined>,
  granularity: MaybeRefOrGetter<XapiStatsGranularity>
) {
  const { stats, register, unregister } = useFetchStats<T, S>(getStats, granularity)

  let registeredObject: T | undefined

  // Watching the uuid rather than the object, so that a store update of the same object doesn't unregister and
  // re-register it
  watch(
    () => toValue(object)?.uuid,
    () => {
      if (registeredObject !== undefined) {
        unregister(registeredObject)
      }

      registeredObject = toValue(object)

      if (registeredObject !== undefined) {
        register(registeredObject)
      }
    },
    { immediate: true }
  )

  return {
    stats: computed(() => stats.value[0]?.response),
    hasError: computed(() => stats.value[0]?.hasError === true),
  }
}
