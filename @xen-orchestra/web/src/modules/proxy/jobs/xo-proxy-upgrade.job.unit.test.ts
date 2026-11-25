import type { XoProxyUpgradeOptions } from '@/modules/proxy/jobs/xo-proxy-args.ts'
import { useXoProxyUpgradeJob } from '@/modules/proxy/jobs/xo-proxy-upgrade.job.ts'
import type { FrontXoProxy } from '@/modules/proxy/remote-resources/use-xo-proxy-collection.ts'
import { fetchPost } from '@/shared/utils/fetch.util.ts'
import { createApiError } from '@/test/create-api-error.ts'
import { createProxy } from '@/test/create-proxy.ts'
import { t } from '@/test/i18n.ts'
import { itCanRun, itCannotRun, itRejectsWithRequestError } from '@/test/job-cases.ts'
import { expectJobRunning } from '@/test/job-running.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { mockedExport } from '@/test/spy-on-module.ts'
import { HttpCodes } from '@core/types/http-codes.type.ts'

const post = mockedExport(fetchPost)

beforeEach(() => {
  post.mockResolvedValue(undefined)
})

const proxyWithVm = createProxy({ vmUuid: 'vm-1' as FrontXoProxy['vmUuid'] })

const proxyWithoutVm = createProxy({ address: '10.0.1.20:443', vmUuid: undefined })

function mountUpgradeJob(proxy: FrontXoProxy | undefined, options: XoProxyUpgradeOptions = {}) {
  return mountComposable(() => useXoProxyUpgradeJob(proxy, options)).wrapper.vm
}

describe('run', () => {
  it('upgrades the proxy synchronously, with the options', async () => {
    const result = await mountUpgradeJob(proxyWithVm, { ignoreRunningJobs: true }).run()

    expect(post).toHaveBeenCalledWith('proxies/proxy-1/actions/upgrade?sync=true', { ignoreRunningJobs: true })
    expect(result).toEqual({ hasRunningBackupJobs: false })
  })

  it('reports running backup jobs when the API refuses the upgrade with a conflict', async () => {
    post.mockRejectedValue(createApiError(HttpCodes.Conflict))

    await expect(mountUpgradeJob(proxyWithVm).run()).resolves.toEqual({ hasRunningBackupJobs: true })
  })

  it('propagates another API error', async () => {
    // 502: the proxy is unreachable
    const error = createApiError(502)
    post.mockRejectedValue(error)

    await expect(mountUpgradeJob(proxyWithVm).run()).rejects.toBe(error)
  })

  itRejectsWithRequestError('propagates the error of the request', {
    request: post,
    errorMessage: 'request failed',
    run: () => mountUpgradeJob(proxyWithVm).run(),
  })
})

describe('validate', () => {
  itCanRun([
    { name: 'can run on a proxy', mountJob: () => mountUpgradeJob(proxyWithoutVm) },
    {
      name: 'can force the upgrade of a proxy with a VM',
      mountJob: () => mountUpgradeJob(proxyWithVm, { force: true }),
    },
  ])

  itCannotRun([
    {
      name: 'cannot run without proxy',
      mountJob: () => mountUpgradeJob(undefined),
      errorMessage: t('job:proxy:missing-proxy'),
    },
    {
      name: 'cannot force the upgrade of a proxy without VM, as it reboots the VM',
      mountJob: () => mountUpgradeJob(proxyWithoutVm, { force: true }),
      errorMessage: t('job:proxy-upgrade:force-needs-vm'),
    },
  ])

  it('cannot run while the proxy is being upgraded', () => {
    post.mockReturnValue(new Promise(() => {}))

    expectJobRunning(mountUpgradeJob(proxyWithVm), t('job:proxy-upgrade:in-progress'))
  })
})
