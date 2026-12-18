import type { XoProxyEditPayload } from '@/modules/proxy/jobs/xo-proxy-edit-args.ts'
import { useXoProxyEditJob } from '@/modules/proxy/jobs/xo-proxy-edit.job.ts'
import type { FrontXoProxy } from '@/modules/proxy/remote-resources/use-xo-proxy-collection.ts'
import { fetchPatch } from '@/shared/utils/fetch.util.ts'
import { createProxy } from '@/test/create-proxy.ts'
import { t } from '@/test/i18n.ts'
import { itCanRun, itCannotRun, itRejectsWithRequestError } from '@/test/job-cases.ts'
import { expectJobRunning } from '@/test/job-running.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { mockedExport } from '@/test/spy-on-module.ts'

const patch = mockedExport(fetchPatch)

beforeEach(() => {
  patch.mockResolvedValue(undefined)
})

function mountEditJob(proxy: FrontXoProxy | undefined, payload?: XoProxyEditPayload) {
  return mountComposable(() => useXoProxyEditJob(proxy, payload)).wrapper.vm
}

describe('run', () => {
  it('sends the changed fields of the proxy', async () => {
    await mountEditJob(createProxy(), { name: 'Proxy site B', address: null }).run()

    expect(patch).toHaveBeenCalledWith('proxies/proxy-1', { name: 'Proxy site B', address: null })
  })

  it.each([
    { case: 'without payload', payload: undefined },
    { case: 'with an empty payload', payload: {} },
  ])('sends no request $case', async ({ payload }) => {
    await mountEditJob(createProxy(), payload).run()

    expect(patch).not.toHaveBeenCalled()
  })

  itRejectsWithRequestError('propagates the error of the request', {
    request: patch,
    errorMessage: 'request failed',
    run: () => mountEditJob(createProxy(), { name: 'Proxy site B' }).run(),
  })
})

describe('validate', () => {
  itCanRun([{ name: 'can run on a proxy', mountJob: () => mountEditJob(createProxy()) }])

  itCannotRun([
    {
      name: 'cannot run without proxy',
      mountJob: () => mountEditJob(undefined),
      errorMessage: t('job:proxy:missing-proxy'),
    },
  ])

  it('cannot run while the proxy is being edited', () => {
    patch.mockReturnValue(new Promise(() => {}))

    expectJobRunning(mountEditJob(createProxy(), { name: 'Proxy site B' }), t('job:proxy-edit:in-progress'))
  })
})
