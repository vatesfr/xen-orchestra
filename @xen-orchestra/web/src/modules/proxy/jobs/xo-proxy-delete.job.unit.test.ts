import { useXoProxyDeleteJob } from '@/modules/proxy/jobs/xo-proxy-delete.job.ts'
import type { FrontXoProxy } from '@/modules/proxy/remote-resources/use-xo-proxy-collection.ts'
import { fetchDelete } from '@/shared/utils/fetch.util.ts'
import { createTwoProxies } from '@/test/create-proxy.ts'
import { t } from '@/test/i18n.ts'
import { itCanRun, itCannotRun } from '@/test/job-cases.ts'
import { expectJobRunning } from '@/test/job-running.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { silenceConsoleError } from '@/test/silence-console-error.ts'
import { mockedExport } from '@/test/spy-on-module.ts'

const remove = mockedExport(fetchDelete)

beforeEach(() => {
  remove.mockResolvedValue(undefined)
})

const [firstProxy, secondProxy] = createTwoProxies()

function mountDeleteJob(proxies: FrontXoProxy[]) {
  return mountComposable(() => useXoProxyDeleteJob(() => proxies)).wrapper.vm
}

describe('run', () => {
  it('deletes every proxy', async () => {
    await mountDeleteJob([firstProxy, secondProxy]).run()

    expect(remove).toHaveBeenCalledWith('proxies/proxy-1')
    expect(remove).toHaveBeenCalledWith('proxies/proxy-2')
  })

  it('returns the result of each deletion, a failure not stopping the others', async () => {
    silenceConsoleError()

    const error = new Error('request failed')
    remove.mockRejectedValueOnce(error)

    const results = await mountDeleteJob([firstProxy, secondProxy]).run()

    expect(results).toEqual([
      { status: 'rejected', reason: error },
      { status: 'fulfilled', value: undefined },
    ])
  })
})

describe('validate', () => {
  itCanRun([
    { name: 'can run on a proxy', mountJob: () => mountDeleteJob([firstProxy]) },
    { name: 'can run on several proxies', mountJob: () => mountDeleteJob([firstProxy, secondProxy]) },
  ])

  itCannotRun([
    {
      name: 'cannot run without proxy',
      mountJob: () => mountDeleteJob([]),
      errorMessage: t('job:proxy:missing-proxy'),
    },
  ])

  it('cannot run while the proxy is being deleted', () => {
    remove.mockReturnValue(new Promise(() => {}))

    expectJobRunning(mountDeleteJob([firstProxy]), t('job:proxy-delete:in-progress'))
  })
})
