import { useXoProxyDeleteJob } from '@/modules/proxy/jobs/xo-proxy-delete.job.ts'
import type { FrontXoProxy } from '@/modules/proxy/remote-resources/use-xo-proxy-collection.ts'
import { fetchDelete } from '@/shared/utils/fetch.util.ts'
import { createProxy } from '@/test/create-proxy.ts'
import { t } from '@/test/i18n.ts'
import { itCanRun, itCannotRun, itRejectsWithRequestError } from '@/test/job-cases.ts'
import { expectJobRunning } from '@/test/job-running.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { mockedExport } from '@/test/spy-on-module.ts'

const remove = mockedExport(fetchDelete)

beforeEach(() => {
  remove.mockResolvedValue(undefined)
})

function mountDeleteJob(proxy: FrontXoProxy | undefined) {
  return mountComposable(() => useXoProxyDeleteJob(proxy)).wrapper.vm
}

describe('run', () => {
  it('deletes the proxy', async () => {
    await mountDeleteJob(createProxy()).run()

    expect(remove).toHaveBeenCalledWith('proxies/proxy-1')
  })

  itRejectsWithRequestError('propagates the error of the request', {
    request: remove,
    errorMessage: 'request failed',
    run: () => mountDeleteJob(createProxy()).run(),
  })
})

describe('validate', () => {
  itCanRun([{ name: 'can run on a proxy', mountJob: () => mountDeleteJob(createProxy()) }])

  itCannotRun([
    {
      name: 'cannot run without proxy',
      mountJob: () => mountDeleteJob(undefined),
      errorMessage: t('job:proxy:missing-proxy'),
    },
  ])

  it('cannot run while the proxy is being deleted', () => {
    remove.mockReturnValue(new Promise(() => {}))

    expectJobRunning(mountDeleteJob(createProxy()), t('job:proxy-delete:in-progress'))
  })
})
