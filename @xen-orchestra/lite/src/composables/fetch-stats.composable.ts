import { RRD_STEP_FROM_STRING, type XapiStatsResponse } from '@/libs/xapi-stats.ts'
import type { XenApiHost, XenApiVm } from '@/libs/xen-api/xen-api.types.ts'
import type { XapiHostStatsRaw, XapiStatsGranularity, XapiVmStatsRaw } from '@vates/types/common'
import { type Pausable, promiseTimeout, useTimeoutPoll } from '@vueuse/core'
import {
  computed,
  type ComputedRef,
  markRaw,
  type MaybeRefOrGetter,
  onUnmounted,
  ref,
  type Ref,
  toValue,
  watch,
} from 'vue'

export type Stat<T> = {
  canBeExpired: boolean
  hasError: boolean
  id: string
  name: string
  response: XapiStatsResponse<T> | undefined
  readonly stats: T | undefined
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

const RETRY_DELAY_S = 10

export default function useFetchStats<
  T extends XenApiHost | XenApiVm,
  S extends XapiHostStatsRaw | XapiVmStatsRaw = T extends XenApiHost ? XapiHostStatsRaw : XapiVmStatsRaw,
>(getStats: GetStats<T, S>, granularity: MaybeRefOrGetter<XapiStatsGranularity>): FetchedStats<T, S> {
  const stats = ref(new Map()) as Ref<Map<string, Stat<S>>>
  const timestamp = ref<number[]>([0, 0])
  const abortController = new AbortController()
  const registeredObjects = new Map<T['uuid'], { object: T; granularity: XapiStatsGranularity }>()

  const getMapKey = (uuid: T['uuid'], objectGranularity: XapiStatsGranularity) => `${uuid}-${objectGranularity}`

  const register = (object: T) => {
    const objectGranularity = toValue(granularity)
    registeredObjects.set(object.uuid, { object, granularity: objectGranularity })

    const mapKey = getMapKey(object.uuid, objectGranularity)
    if (stats.value.has(mapKey)) {
      stats.value.get(mapKey)!.pausable.resume()
      return
    }

    let isFirstCall = true

    const pausable = useTimeoutPoll(
      async () => {
        let newStats: XapiStatsResponse<S> | undefined
        let hasError = false
        const ignoreExpired = isFirstCall
        isFirstCall = false

        try {
          newStats = await getStats(object.uuid, objectGranularity, ignoreExpired, {
            abortSignal: abortController.signal,
          })
        } catch {
          hasError = true
        }

        const stat = stats.value.get(mapKey)

        // A removed entry is paused first, so an inactive loop means its entry was removed (and maybe replaced by a
        // new one with the same key) while the request was pending
        if (stat === undefined || !pausable.isActive.value) {
          return
        }

        stat.hasError = hasError

        if (newStats === undefined) {
          await promiseTimeout(Math.min(RRD_STEP_FROM_STRING[objectGranularity], RETRY_DELAY_S) * 1000)
          return
        }

        timestamp.value = [
          newStats.endTimestamp -
            RRD_STEP_FROM_STRING[objectGranularity] *
              ((Object.values(newStats.stats).find(Array.isArray)?.length ?? 0) - 1),
          newStats.endTimestamp,
        ]

        if (stat.response?.endTimestamp !== newStats.endTimestamp) {
          stat.response = markRaw(newStats)
        }
        stat.canBeExpired = newStats.canBeExpired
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
      get stats() {
        return this.response?.stats
      },
      pausable,
    })
  }

  const removeStat = (uuid: T['uuid'], objectGranularity: XapiStatsGranularity) => {
    const mapKey = getMapKey(uuid, objectGranularity)
    stats.value.get(mapKey)?.pausable.pause()
    stats.value.delete(mapKey)
  }

  const unregister = (object: T) => {
    const registeredObject = registeredObjects.get(object.uuid)

    if (registeredObject === undefined) {
      return
    }

    registeredObjects.delete(object.uuid)
    removeStat(object.uuid, registeredObject.granularity)
  }

  watch(
    () => toValue(granularity),
    newGranularity => {
      const outdatedObjects = [...registeredObjects.values()].filter(
        registeredObject => registeredObject.granularity !== newGranularity
      )

      outdatedObjects.forEach(({ object, granularity: objectGranularity }) =>
        removeStat(object.uuid, objectGranularity)
      )
      timestamp.value = [0, 0]
      outdatedObjects.forEach(({ object }) => register(object))
    }
  )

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
