import { BASE_URL } from '@/shared/utils/fetch.util.ts'

// The options of each request the stubbed `fetch` (see `setup.ts`, `stub-fetch-response.ts`) sent to this endpoint of
// the REST API with this method
function findRequestOptions(method: string, endpoint: string) {
  return vi
    .mocked(fetch)
    .mock.calls.filter(([url, options]) => url === `${BASE_URL}/${endpoint}` && options?.method === method)
    .map(([, options]) => options)
}

// Whether the stubbed `fetch` sent this request to the REST API, with this JSON body when one is given
export function hasRequested(method: string, endpoint: string, body?: unknown) {
  return findRequestOptions(method, endpoint).some(
    options => body === undefined || options?.body === JSON.stringify(body)
  )
}

// Whether the stubbed `fetch` posted this file as raw bytes to the REST API; `endpoint` holds the query string if any
export function hasUploaded(endpoint: string, file: File) {
  return findRequestOptions('POST', endpoint).some(
    options => options?.body === file && new Headers(options.headers).get('Content-Type') === 'application/octet-stream'
  )
}
