import { REQUEST_TIMEOUT_MS, RETRY_DELAY_MS, useFetchStats } from '@/shared/composables/fetch-stats.composable.ts'
import { RRD_STEP_FROM_STRING } from '@/shared/utils/rest-api-stats.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import type { XoHost } from '@vates/types'
import type { XapiStatsGranularity } from '@vates/types/common'
import { flushPromises } from '@vue/test-utils'
import { nextTick, ref, watch } from 'vue'

type PendingRequest = {
  url: string
  respond: (body: unknown) => void
  fail: () => void
}

const HOST_A = 'host-a' as XoHost['id']

const HOST_B = 'host-b' as XoHost['id']

const SECONDS_INTERVAL_MS = RRD_STEP_FROM_STRING.seconds * 1000

let requests: PendingRequest[]

function stubPendingFetch() {
  requests = []

  const fetchMock = vi.fn(
    (url: string, init?: RequestInit) =>
      new Promise<Response>((resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(init.signal!.reason))

        const jsonResponse = (status: number, body: unknown) =>
          new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

        requests.push({
          url,
          respond: body => resolve(jsonResponse(200, body)),
          fail: () => resolve(jsonResponse(500, { error: 'unreachable' })),
        })
      })
  )

  vi.stubGlobal('fetch', fetchMock)

  return fetchMock
}

function mountFetchStats(id: XoHost['id'] | undefined, granularity: XapiStatsGranularity = 'seconds') {
  const idRef = ref(id)
  const granularityRef = ref(granularity)

  const { wrapper } = mountComposable(() => useFetchStats('host', idRef, granularityRef))

  return { result: wrapper.vm, idRef, granularityRef }
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] })

  vi.spyOn(AbortSignal, 'timeout').mockImplementation(delay => {
    const controller = new AbortController()

    setTimeout(() => controller.abort(new DOMException('The request timed out', 'TimeoutError')), delay)

    return controller.signal
  })
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

it("doesn't send a request while the id is undefined", async () => {
  const fetchMock = stubPendingFetch()

  const { result } = mountFetchStats(undefined)

  await vi.advanceTimersByTimeAsync(SECONDS_INTERVAL_MS * 2)

  expect(fetchMock).not.toHaveBeenCalled()
  expect(result.data).toBeNull()
  expect(result.error).toBeNull()
})

it('exposes the stats of the requested object and granularity', async () => {
  stubPendingFetch()

  const { result } = mountFetchStats(HOST_A)

  await flushPromises()

  expect(requests[0].url).toBe(`/rest/v0/hosts/${HOST_A}/stats?granularity=seconds`)

  requests[0].respond({ endTimestamp: 1 })
  await flushPromises()

  expect(result.data).toEqual({ endTimestamp: 1 })
  expect(result.error).toBeNull()
})

it('retries a failed request after the retry delay, then clears the error', async () => {
  const fetchMock = stubPendingFetch()

  const { result } = mountFetchStats(HOST_A, 'hours')

  await flushPromises()
  requests[0].fail()
  await flushPromises()

  expect(result.error).not.toBeNull()

  await vi.advanceTimersByTimeAsync(RETRY_DELAY_MS - 1)

  expect(fetchMock).toHaveBeenCalledTimes(1)

  await vi.advanceTimersByTimeAsync(1)

  expect(fetchMock).toHaveBeenCalledTimes(2)

  requests[1].respond({ endTimestamp: 2 })
  await flushPromises()

  expect(result.data).toEqual({ endTimestamp: 2 })
  expect(result.error).toBeNull()
})

it('reports an error when the request times out', async () => {
  stubPendingFetch()

  const { result } = mountFetchStats(HOST_A, 'hours')

  await flushPromises()
  await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS)
  await flushPromises()

  expect(result.error).not.toBeNull()
})

it('times out the request that replaced an aborted one', async () => {
  stubPendingFetch()

  const { result, granularityRef } = mountFetchStats(HOST_A, 'hours')

  await flushPromises()

  granularityRef.value = 'days'
  await flushPromises()

  await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS)
  await flushPromises()

  expect(result.error).not.toBeNull()
})

it("doesn't report an error nor retry when a request is aborted by a back-and-forth granularity change", async () => {
  const fetchMock = stubPendingFetch()

  const { result, granularityRef } = mountFetchStats(HOST_A, 'hours')

  const errors: unknown[] = []

  watch(
    () => result.error,
    newError => errors.push(newError),
    { flush: 'sync' }
  )

  await flushPromises()

  granularityRef.value = 'days'
  await nextTick()

  granularityRef.value = 'hours'
  await flushPromises()

  requests.at(-1)!.respond({ endTimestamp: 1 })
  await flushPromises()

  const requestCount = fetchMock.mock.calls.length

  await vi.advanceTimersByTimeAsync(RETRY_DELAY_MS)

  expect(errors.filter(error => error !== null)).toEqual([])
  expect(fetchMock).toHaveBeenCalledTimes(requestCount)
})

it('ignores the response of a request sent for a previous id', async () => {
  stubPendingFetch()

  const { result, idRef } = mountFetchStats(HOST_A)

  await flushPromises()

  idRef.value = HOST_B
  await flushPromises()

  requests[0].respond({ host: HOST_A })
  await flushPromises()

  expect(result.data).toBeNull()
  expect(result.error).toBeNull()

  requests.at(-1)!.respond({ host: HOST_B })
  await flushPromises()

  expect(result.data).toEqual({ host: HOST_B })
})

it('clears the data and the error when the granularity changes', async () => {
  stubPendingFetch()

  const { result, granularityRef } = mountFetchStats(HOST_A)

  await flushPromises()
  requests[0].respond({ endTimestamp: 1 })
  await flushPromises()

  expect(result.data).not.toBeNull()

  granularityRef.value = 'minutes'
  await nextTick()

  expect(result.data).toBeNull()
  expect(result.error).toBeNull()
})

it("doesn't send a new request while the previous one is pending", async () => {
  const fetchMock = stubPendingFetch()

  mountFetchStats(HOST_A)

  await flushPromises()
  await vi.advanceTimersByTimeAsync(SECONDS_INTERVAL_MS * 3)

  expect(fetchMock).toHaveBeenCalledTimes(1)

  requests[0].respond({ endTimestamp: 1 })
  await flushPromises()
  await vi.advanceTimersByTimeAsync(SECONDS_INTERVAL_MS)

  expect(fetchMock).toHaveBeenCalledTimes(2)
})
