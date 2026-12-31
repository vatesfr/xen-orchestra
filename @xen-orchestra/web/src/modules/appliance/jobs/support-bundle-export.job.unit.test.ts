import { useSupportBundleExportJob } from '@/modules/appliance/jobs/support-bundle-export.job.ts'
import type { SupportBundlePayload } from '@/modules/appliance/types/support-bundle.type.ts'
import { t } from '@/test/i18n.ts'
import { itCannotRun, itCanRun } from '@/test/job-cases.ts'
import { expectJobRunning } from '@/test/job-running.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { stubFetchServerError } from '@/test/stub-fetch-response.ts'

const PAYLOAD: SupportBundlePayload = { passphrase: 'secret', anonymize: true, groups: ['tasks'] }

const downloadedNames: string[] = []

beforeEach(() => {
  downloadedNames.length = 0
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:bundle')
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    downloadedNames.push(this.download)
  })
})

afterEach(() => {
  vi.restoreAllMocks()
})

function mountExportJob(payload: SupportBundlePayload | undefined) {
  return mountComposable(() => useSupportBundleExportJob(payload)).wrapper.vm
}

function stubBundle(headers: Record<string, string>) {
  const fetchMock = vi.fn<(url: string, options: RequestInit) => Promise<Response>>(
    async () => new Response('encrypted', { headers })
  )
  vi.stubGlobal('fetch', fetchMock)

  return fetchMock
}

describe('run', () => {
  it('posts the payload and downloads the bundle under the name given by the server', async () => {
    const fetchMock = stubBundle({ 'Content-Disposition': 'attachment; filename="bundle.pgp"' })

    await mountExportJob(PAYLOAD).run()

    const [url, options] = fetchMock.mock.calls[0]
    expect(url).toBe('/rest/v0/xoa/support-bundle')
    expect(options.method).toBe('POST')
    expect(JSON.parse(options.body as string)).toEqual(PAYLOAD)
    expect(downloadedNames).toEqual(['bundle.pgp'])
  })

  it('downloads the bundle under a default name when the server gives none', async () => {
    stubBundle({})

    await mountExportJob(PAYLOAD).run()

    expect(downloadedNames).toEqual(['xo-support-bundle.ndjson.gz.pgp'])
  })

  it('downloads nothing when the request fails', async () => {
    stubFetchServerError()

    await expect(mountExportJob(PAYLOAD).run()).rejects.toMatchObject({ status: 500 })

    expect(downloadedNames).toEqual([])
  })

  it('rejects with the status of an error which is not in JSON', async () => {
    const response = new Response('<!DOCTYPE html>', { status: 404, statusText: 'Not Found' })
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response))

    await expect(mountExportJob(PAYLOAD).run()).rejects.toMatchObject({
      status: 404,
      cause: { error: '404 Not Found' },
    })
  })

  it('downloads nothing when the server interrupts the bundle', async () => {
    const body = new ReadableStream({ start: controller => controller.error(new Error('interrupted')) })
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(body)))

    await expect(mountExportJob(PAYLOAD).run()).rejects.toThrow('interrupted')

    expect(downloadedNames).toEqual([])
  })
})

describe('validate', () => {
  itCanRun([{ name: 'can run with a passphrase', mountJob: () => mountExportJob(PAYLOAD) }])

  itCannotRun([
    {
      name: 'cannot run without payload',
      mountJob: () => mountExportJob(undefined),
      errorMessage: t('job:arg:missing-payload'),
    },
    {
      name: 'cannot run without passphrase',
      mountJob: () => mountExportJob({ ...PAYLOAD, passphrase: '' }),
      errorMessage: t('job:arg:passphrase-required'),
    },
  ])

  it('cannot run while a bundle is being exported', () => {
    vi.stubGlobal('fetch', vi.fn().mockReturnValue(new Promise(() => {})))

    expectJobRunning(mountExportJob(PAYLOAD), t('job:support-bundle-export:in-progress'))
  })
})
