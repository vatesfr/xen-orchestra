import { RRD_STEP_FROM_STRING } from '@/shared/utils/rest-api-stats.ts'
import type { XoHost, XoPool, XoVm } from '@vates/types'
import type { XapiHostStats, XapiPoolStats, XapiStatsGranularity, XapiVmStats } from '@vates/types/common'
import { useFetch, useIntervalFn, useTimeoutFn } from '@vueuse/core'
import { computed, type MaybeRefOrGetter, shallowRef, type ShallowRef, toValue, watch } from 'vue'

// In milliseconds
const RETRY_DELAY = 10_000

// In milliseconds. A request without an answer fails after this delay, rather than holding back the next ones
const REQUEST_TIMEOUT = 30_000

type StatsByObjectType = {
  host: { stats: XapiHostStats; id: XoHost['id'] }
  vm: { stats: XapiVmStats; id: XoVm['id'] }
  pool: { stats: XapiPoolStats; id: XoPool['id'] }
}

/**
 * Polls the stats of an object at the pace of the granularity.
 *
 * An `undefined` ID pauses the polling, e.g. while the object is halted and has no stats.
 *
 * After a failure, `data` keeps the last fetched stats, and `error` is kept until a request succeeds.
 */
export function useFetchStats<T extends keyof StatsByObjectType>(
  objectType: T,
  id: MaybeRefOrGetter<StatsByObjectType[T]['id'] | undefined>,
  granularity: MaybeRefOrGetter<XapiStatsGranularity>
): {
  data: ShallowRef<StatsByObjectType[T]['stats'] | null>
  error: ShallowRef<any>
  isFetching: Readonly<ShallowRef<boolean>>
} {
  const url = computed(() => `/rest/v0/${objectType}s/${toValue(id)}/stats?granularity=${toValue(granularity)}`)

  // `useFetch` clears its own `data` on a failure and its `error` on each request: both are kept here instead
  const data = shallowRef<StatsByObjectType[T]['stats'] | null>(null)
  const error = shallowRef<any>(null)

  // A failure is retried soon rather than at the next poll, which can be an hour or a day later
  const { start: scheduleRetry } = useTimeoutFn(() => refresh(), RETRY_DELAY, { immediate: false })

  // `refetch` alone fetches when the URL changes: an immediate interval callback would also fire on a granularity change
  const { execute, isFetching } = useFetch(url, {
    refetch: true,
    timeout: REQUEST_TIMEOUT,
    beforeFetch({ options, cancel }) {
      if (toValue(id) === undefined) {
        cancel()
      }

      options.credentials = 'include'

      return { options }
    },
    afterFetch(fetchContext) {
      // The response for another object or granularity is ignored
      if (fetchContext.context.url === url.value) {
        data.value = fetchContext.data
        error.value = null
      }

      return fetchContext
    },
    onFetchError(fetchContext) {
      // A URL change cancels the pending request, whose URL is then not the current one: that cancellation is not a
      // failure, unlike a timeout
      if (fetchContext.context.url === url.value) {
        error.value = fetchContext.error
        scheduleRetry()
      }

      return fetchContext
    },
  })
    .get()
    .json()

  // A new request would cancel the pending one, so a server slower than the poll would never answer
  function refresh() {
    if (!isFetching.value) {
      execute()
    }
  }

  useIntervalFn(refresh, () => RRD_STEP_FROM_STRING[toValue(granularity)] * 1000)

  // The data and error of another object or granularity must not be shown while the new ones are fetched
  watch(url, () => {
    data.value = null
    error.value = null
  })

  return {
    data,
    error,
    isFetching,
  }
}
