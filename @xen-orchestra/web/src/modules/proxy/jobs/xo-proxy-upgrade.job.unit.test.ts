import type { XoProxyUpgradeOptions } from '@/modules/proxy/jobs/xo-proxy-upgrade-args.ts'
import { useXoProxyUpgradeJob } from '@/modules/proxy/jobs/xo-proxy-upgrade.job.ts'
import type { FrontXoProxy } from '@/modules/proxy/remote-resources/use-xo-proxy-collection.ts'
import { fetchPost } from '@/shared/utils/fetch.util.ts'
import { createApiError } from '@/test/create-api-error.ts'
import { createProxy } from '@/test/create-proxy.ts'
import { t } from '@/test/i18n.ts'
import { itCanRun, itCannotRun } from '@/test/job-cases.ts'
import { expectJobRunning } from '@/test/job-running.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { silenceConsoleError } from '@/test/silence-console-error.ts'
import { mockedExport } from '@/test/spy-on-module.ts'
import { HttpCodes } from '@core/types/http-codes.type.ts'

const post = mockedExport(fetchPost)

beforeEach(() => {
  post.mockResolvedValue(undefined)
})

const proxyWithVm = createProxy({ vmUuid: 'vm-1' as FrontXoProxy['vmUuid'] })

const proxyWithoutVm = createProxy({
  id: 'proxy-2' as FrontXoProxy['id'],
  address: '10.0.1.20:443',
  vmUuid: undefined,
})

function mountUpgradeJob(proxies: FrontXoProxy[], options: XoProxyUpgradeOptions = {}) {
  return mountComposable(() => useXoProxyUpgradeJob(() => proxies, options)).wrapper.vm
}

describe('run', () => {
  it('upgrades every proxy synchronously, with the options', async () => {
    const results = await mountUpgradeJob([proxyWithVm, proxyWithoutVm], { ignoreRunningJobs: true }).run()

    expect(post).toHaveBeenCalledWith('proxies/proxy-1/actions/upgrade?sync=true', { ignoreRunningJobs: true })
    expect(post).toHaveBeenCalledWith('proxies/proxy-2/actions/upgrade?sync=true', { ignoreRunningJobs: true })
    expect(results).toEqual([
      { status: 'fulfilled', value: { hasRunningBackupJobs: false } },
      { status: 'fulfilled', value: { hasRunningBackupJobs: false } },
    ])
  })

  it('reports running backup jobs on the proxies whose upgrade the API refuses because of running jobs', async () => {
    post.mockRejectedValueOnce(createApiError(HttpCodes.Conflict, { data: { object: 'runningJobs' } }))

    await expect(mountUpgradeJob([proxyWithVm, proxyWithoutVm]).run()).resolves.toEqual([
      { status: 'fulfilled', value: { hasRunningBackupJobs: true } },
      { status: 'fulfilled', value: { hasRunningBackupJobs: false } },
    ])
  })

  it('returns another conflict, such as an unknown proxy VM, as a failure of its proxy', async () => {
    silenceConsoleError()

    const error = createApiError(HttpCodes.Conflict, { data: { object: proxyWithVm.id, property: 'vmUuid' } })
    post.mockRejectedValueOnce(error)

    await expect(mountUpgradeJob([proxyWithVm, proxyWithoutVm]).run()).resolves.toEqual([
      { status: 'rejected', reason: error },
      { status: 'fulfilled', value: { hasRunningBackupJobs: false } },
    ])
  })

  it('returns another API error as a failure of its proxy only', async () => {
    silenceConsoleError()

    const error = createApiError(502)
    post.mockRejectedValueOnce(error)

    await expect(mountUpgradeJob([proxyWithVm, proxyWithoutVm]).run()).resolves.toEqual([
      { status: 'rejected', reason: error },
      { status: 'fulfilled', value: { hasRunningBackupJobs: false } },
    ])
  })
})

describe('validate', () => {
  itCanRun([
    { name: 'can run on a proxy', mountJob: () => mountUpgradeJob([proxyWithoutVm]) },
    { name: 'can run on several proxies', mountJob: () => mountUpgradeJob([proxyWithVm, proxyWithoutVm]) },
    {
      name: 'can force the upgrade of a proxy with a VM',
      mountJob: () => mountUpgradeJob([proxyWithVm], { force: true }),
    },
  ])

  itCannotRun([
    {
      name: 'cannot run without proxy',
      mountJob: () => mountUpgradeJob([]),
      errorMessage: t('job:proxy:missing-proxy'),
    },
    {
      name: 'cannot force the upgrade of a proxy without VM, as it reboots the VM',
      mountJob: () => mountUpgradeJob([proxyWithoutVm], { force: true }),
      errorMessage: t('job:proxy-upgrade:force-needs-vm'),
    },
    {
      name: 'cannot force the upgrade of several proxies when one has no VM',
      mountJob: () => mountUpgradeJob([proxyWithVm, proxyWithoutVm], { force: true }),
      errorMessage: t('job:proxy-upgrade:n-proxies-without-vm', { n: 1 }),
    },
  ])

  it('cannot run while the proxy is being upgraded', () => {
    post.mockReturnValue(new Promise(() => {}))

    expectJobRunning(mountUpgradeJob([proxyWithVm]), t('job:proxy-upgrade:in-progress'))
  })
})
