import { RRD_STEP_FROM_STRING } from '@/shared/utils/rest-api-stats.ts'
import type { XoHost, XoPool, XoVm } from '@vates/types'
import type { XapiHostStats, XapiPoolStats, XapiStatsGranularity, XapiVmStats } from '@vates/types/common'
import { useFetch, useIntervalFn, useTimeoutFn } from '@vueuse/core'
import { computed, type MaybeRefOrGetter, shallowRef, type ShallowRef, toValue, watch } from 'vue'

const RETRY_DELAY_MS = 10_000

const REQUEST_TIMEOUT = 30_000

type StatsByObjectType = {
  host: { stats: XapiHostStats; id: XoHost['id'] }
  vm: { stats: XapiVmStats; id: XoVm['id'] }
  pool: { stats: XapiPoolStats; id: XoPool['id'] }
}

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

  const data = shallowRef<StatsByObjectType[T]['stats'] | null>(null)
  const error = shallowRef<any>(null)

  const { start: scheduleRetry } = useTimeoutFn(() => refresh(), RETRY_DELAY_MS, { immediate: false })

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
      if (fetchContext.context.url === url.value) {
        data.value = fetchContext.data
        error.value = null
      }

      return fetchContext
    },
    onFetchError(fetchContext) {
      if (fetchContext.context.url === url.value) {
        error.value = fetchContext.error
        scheduleRetry()
      }

      return fetchContext
    },
  })
    .get()
    .json()

  function refresh() {
    if (!isFetching.value) {
      execute()
    }
  }

  useIntervalFn(refresh, () => RRD_STEP_FROM_STRING[toValue(granularity)] * 1000)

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
