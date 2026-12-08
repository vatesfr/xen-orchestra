import { ApiError } from '@/shared/error/api.error.ts'
import { fetchUpload, withQuery } from '@/shared/utils/fetch.util.ts'
import { hasUploaded } from '@/test/fetch-requests.ts'
import { SERVER_ERROR_MESSAGE, stubFetchResponse, stubFetchServerError } from '@/test/stub-fetch-response.ts'
import { createFile } from '@core-test/create-file.ts'

const FILE = createFile()

describe('withQuery', () => {
  it.each([
    ['without query', undefined, 'srs/sr-1/vdis'],
    ['with an empty query', {}, 'srs/sr-1/vdis'],
    ['with only undefined values', { name_description: undefined }, 'srs/sr-1/vdis'],
    [
      'with its encoded query, undefined values left out',
      { format: 'raw', name_label: 'My disk', name_description: undefined },
      'srs/sr-1/vdis?format=raw&name_label=My+disk',
    ],
  ])('appends to the endpoint %s', (_, query, expectedEndpoint) => {
    expect(withQuery('srs/sr-1/vdis', query)).toBe(expectedEndpoint)
  })
})

describe('fetchUpload', () => {
  it.each([
    ['without query', undefined, 'srs/sr-1/vdis'],
    ['with its query', { format: 'raw' }, 'srs/sr-1/vdis?format=raw'],
  ])('posts the file as raw bytes to the endpoint %s', async (_, query, expectedEndpoint) => {
    stubFetchResponse(201, { id: 'vdi-1' })

    await fetchUpload('srs/sr-1/vdis', FILE, query)

    expect(hasUploaded(expectedEndpoint, FILE)).toBe(true)
  })

  it('resolves with what the REST API answers', async () => {
    stubFetchResponse(201, { id: 'vdi-1' })

    expect(await fetchUpload('srs/sr-1/vdis', FILE)).toEqual({ id: 'vdi-1' })
  })

  it('resolves with nothing when the REST API answers no content', async () => {
    stubFetchResponse(204, undefined)

    expect(await fetchUpload('srs/sr-1/vdis', FILE)).toBeUndefined()
  })

  it('rejects with the status and the explanation of a failed request', async () => {
    stubFetchServerError()

    const upload = fetchUpload('srs/sr-1/vdis', FILE)

    await expect(upload).rejects.toBeInstanceOf(ApiError)
    await expect(upload).rejects.toMatchObject({ status: 500, cause: { error: SERVER_ERROR_MESSAGE } })
  })

  it('rejects with the network error when the request cannot be sent', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))

    await expect(fetchUpload('srs/sr-1/vdis', FILE)).rejects.toThrow('Failed to fetch')
  })
})
