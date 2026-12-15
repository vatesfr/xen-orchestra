import { useXoProxyUpgrade } from '@/modules/proxy/composables/use-xo-proxy-upgrade.composable.ts'
import { useXoProxyUpgradeJob } from '@/modules/proxy/jobs/xo-proxy-upgrade.job.ts'
import type { FrontXoProxy } from '@/modules/proxy/remote-resources/use-xo-proxy-collection.ts'
import { createJobStub } from '@/test/create-job-result.ts'
import { createTwoProxies } from '@/test/create-proxy.ts'
import { createDetachedJobRun } from '@/test/detached-selection-job.ts'
import { t } from '@/test/i18n.ts'
import { mockOverlay, overlayMock } from '@/test/mock-overlay.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { type Ref, toValue } from 'vue'

const upgradeJob = createJobStub(useXoProxyUpgradeJob)
const detachedRun = createDetachedJobRun(upgradeJob.run)

mockOverlay()

beforeEach(() => {
  upgradeJob.reset()
  overlayMock.reset()
})

const [firstProxy, secondProxy] = createTwoProxies()

type ModalOpening = { props: Record<string, unknown>; events: { onConfirm: () => unknown } }

// The upgrade modal and the running jobs one are the same action modal, opened once for each
function getModalOpenings() {
  const [upgradeModalOpening, runningJobsModalOpening] = overlayMock
    .getOverlay()
    .open.mock.calls.map(([opening]) => opening as ModalOpening)

  return { upgradeModalOpening, runningJobsModalOpening }
}

function mountUpgrade(proxies: FrontXoProxy[]) {
  return mountComposable(() => useXoProxyUpgrade(() => proxies)).wrapper.vm
}

async function confirmUpgrade(proxies: FrontXoProxy[]) {
  mountUpgrade(proxies).upgradeAction.onClick?.()

  getModalOpenings().upgradeModalOpening.events.onConfirm()

  await detachedRun.settled()
}

const fulfilled = (hasRunningBackupJobs: boolean) => ({ status: 'fulfilled', value: { hasRunningBackupJobs } }) as const

describe('upgradeAction', () => {
  it('reflects the state of the job', () => {
    upgradeJob.setState({ canRun: false, isRunning: true, errorMessage: t('job:proxy-upgrade:in-progress') })

    expect(mountUpgrade([firstProxy]).upgradeAction).toMatchObject({
      disabled: true,
      busy: true,
      hint: t('job:proxy-upgrade:in-progress'),
    })
  })

  it.each([
    { case: 'a single proxy', proxies: [firstProxy] },
    { case: 'several proxies', proxies: [firstProxy, secondProxy] },
  ])('asks to confirm the upgrade of $case', ({ proxies }) => {
    mountUpgrade(proxies).upgradeAction.onClick?.()

    expect(getModalOpenings().upgradeModalOpening).toEqual({
      props: {
        accent: 'info',
        icon: 'status:info-picto',
        object: 'proxy',
        action: 'upgrade',
        proxyCount: proxies.length,
        proxyName: firstProxy.name,
      },
      events: { onConfirm: expect.any(Function) },
    })
  })
})

describe('on confirm', () => {
  it('runs the job detached so the modal closes right away', async () => {
    await confirmUpgrade([firstProxy])

    expect(upgradeJob.run).toHaveBeenCalledWith({ detached: true, onSuccess: expect.any(Function) })
  })

  it('asks before interrupting the backup jobs of the proxies whose upgrade was refused for them', async () => {
    detachedRun.mockSuccess([fulfilled(true), fulfilled(false)])

    await confirmUpgrade([firstProxy, secondProxy])

    expect(getModalOpenings().runningJobsModalOpening).toEqual({
      props: {
        accent: 'warning',
        icon: 'status:warning-picto',
        object: 'proxy',
        action: 'upgrade-anyway',
        proxyCount: 1,
        proxyName: firstProxy.name,
      },
      events: { onConfirm: expect.any(Function) },
    })
  })

  it('does not ask when no backup job is running', async () => {
    detachedRun.mockSuccess([fulfilled(false), { status: 'rejected', reason: new Error('Proxy unreachable') }])

    await confirmUpgrade([firstProxy, secondProxy])

    expect(getModalOpenings().runningJobsModalOpening).toBeUndefined()
  })

  it('upgrades anyway only the proxies running backup jobs, once confirmed', async () => {
    detachedRun.mockSuccess([fulfilled(false), fulfilled(true)])

    await confirmUpgrade([firstProxy, secondProxy])

    upgradeJob.run.mockReset()
    getModalOpenings().runningJobsModalOpening.events.onConfirm()

    // The second job is the one ignoring the running backup jobs
    const [upgradeAnywayTargets, upgradeAnywayOptions] = upgradeJob.use.mock.calls[1] as [Ref<FrontXoProxy[]>, unknown]

    expect(toValue(upgradeAnywayTargets)).toEqual([secondProxy])
    expect(upgradeAnywayOptions).toEqual({ ignoreRunningJobs: true })
    expect(upgradeJob.run).toHaveBeenCalledWith({ detached: true })
  })
})
