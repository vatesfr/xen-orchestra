export type StubbedResponse = [status: number, body: unknown]

function createJsonResponse([status, body]: StubbedResponse) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

// Replaces the never-settling `fetch` of `src/test/setup.ts` for the current test only (it is stubbed again before each)
export function stubFetchResponse(status: number, body: unknown) {
  return stubFetchResponses([status, body])
}

// The same, answering each request with the next response, the last one repeated
export function stubFetchResponses(...responses: StubbedResponse[]) {
  let index = 0

  const fetchMock = vi.fn(async () => createJsonResponse(responses[Math.min(index++, responses.length - 1)]))

  vi.stubGlobal('fetch', fetchMock)

  return fetchMock
}

export const SERVER_ERROR_MESSAGE = 'unreachable'

// A failure the server explains with a message
export const SERVER_ERROR_RESPONSE: StubbedResponse = [500, { error: SERVER_ERROR_MESSAGE }]

export function stubFetchServerError() {
  return stubFetchResponses(SERVER_ERROR_RESPONSE)
}
