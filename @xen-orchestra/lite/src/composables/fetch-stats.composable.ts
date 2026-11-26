import { RRD_STEP_FROM_STRING, type XapiStatsResponse } from '@/libs/xapi-stats.ts'
import type { XenApiHost, XenApiVm } from '@/libs/xen-api/xen-api.types.ts'
import type { XapiHostStatsRaw, XapiStatsGranularity, XapiVmStatsRaw } from '@vates/types/common'
import { type Pausable, promiseTimeout, useTimeoutPoll } from '@vueuse/core'
import { computed, type ComputedRef, markRaw, onUnmounted, ref, type Ref } from 'vue'

export type Stat<T> = {
  canBeExpired: boolean
  // The last fetch failed: `stats` holds the previous ones, if any
  hasError: boolean
  id: string
  name: string
  // Shaped like the XO REST API stats, which the web-core stats charts expect
  response: XapiStatsResponse<T> | undefined
  stats: T | undefined
  pausable: Pausable
}

export type GetStats<
  T extends XenApiHost | XenApiVm,
  S extends XapiHostStatsRaw | XapiVmStatsRaw = T extends XenApiHost ? XapiHostStatsRaw : XapiVmStatsRaw,
> = (
  uuid: T['uuid'],
  granularity: XapiStatsGranularity,
  ignoreExpired: boolean,
  opts: { abortSignal?: AbortSignal }
) => Promise<XapiStatsResponse<S> | undefined> | undefined

export type FetchedStats<
  T extends XenApiHost | XenApiVm,
  S extends XapiHostStatsRaw | XapiVmStatsRaw = T extends XenApiHost ? XapiHostStatsRaw : XapiVmStatsRaw,
> = {
  register: (object: T) => void
  unregister: (object: T) => void
  stats: ComputedRef<Stat<S>[]>
  timestampStart: ComputedRef<number>
  timestampEnd: ComputedRef<number>
}

// In seconds
const RETRY_DELAY = 10

export default function useFetchStats<
  T extends XenApiHost | XenApiVm,
  S extends XapiHostStatsRaw | XapiVmStatsRaw = T extends XenApiHost ? XapiHostStatsRaw : XapiVmStatsRaw,
>(getStats: GetStats<T, S>, granularity: XapiStatsGranularity): FetchedStats<T, S> {
  const stats = ref(new Map()) as Ref<Map<string, Stat<S>>>
  const timestamp = ref<number[]>([0, 0])
  const abortController = new AbortController()

  const register = (object: T) => {
    const mapKey = `${object.uuid}-${granularity}`
    if (stats.value.has(mapKey)) {
      stats.value.get(mapKey)!.pausable.resume()
      return
    }

    let isFirstCall = true

    const pausable = useTimeoutPoll(
      async () => {
        let newStats: XapiStatsResponse<S> | undefined
        let hasError = false
        // The first call accepts expired cached stats (e.g. when coming back to a page) to show something right away
        const ignoreExpired = isFirstCall
        isFirstCall = false

        try {
          newStats = await getStats(object.uuid, granularity, ignoreExpired, {
            abortSignal: abortController.signal,
          })
        } catch {
          hasError = true
        }

        // The object may have been unregistered while its stats were being fetched
        const stat = stats.value.get(mapKey)

        if (stat === undefined) {
          return
        }

        stat.hasError = hasError

        // Without new stats (failure, disconnected XAPI…), retries soon, but not in a tight loop
        if (newStats === undefined) {
          await promiseTimeout(Math.min(RRD_STEP_FROM_STRING[granularity], RETRY_DELAY) * 1000)
          return
        }

        timestamp.value = [
          newStats.endTimestamp -
            RRD_STEP_FROM_STRING[granularity] * ((Object.values(newStats.stats).find(Array.isArray)?.length ?? 0) - 1),
          newStats.endTimestamp,
        ]

        // Raw: replacing the stats is enough to update the charts, which then read their samples without proxies.
        // Unchanged stats (e.g. the cache read again right after the first call) don't redraw the charts
        if (stat.response?.endTimestamp !== newStats.endTimestamp) {
          stat.stats = markRaw(newStats.stats)
          stat.response = markRaw(newStats)
        }
        stat.canBeExpired = newStats.canBeExpired
        // Cached stats (`canBeExpired`), possibly old (e.g. when coming back to a page), are checked again right away:
        // the next call skips the cache if it's expired, instead of a full interval later, which can be a day
        await promiseTimeout(newStats.canBeExpired ? 0 : newStats.interval * 1000)
      },
      0,
      { immediate: true }
    )

    stats.value.set(mapKey, {
      canBeExpired: false,
      hasError: false,
      id: object.uuid,
      name: object.name_label,
      response: undefined,
      stats: undefined,
      pausable,
    })
  }

  const unregister = (object: T) => {
    const mapKey = `${object.uuid}-${granularity}`
    stats.value.get(mapKey)?.pausable.pause()
    stats.value.delete(mapKey)
  }

  onUnmounted(() => {
    abortController.abort()
    stats.value.forEach(stat => stat.pausable.pause())
  })

  return {
    register,
    unregister,
    stats: computed(() => Array.from(stats.value.values()) as Stat<S>[]),
    timestampStart: computed(() => timestamp.value[0]),
    timestampEnd: computed(() => timestamp.value[1]),
  }
}
