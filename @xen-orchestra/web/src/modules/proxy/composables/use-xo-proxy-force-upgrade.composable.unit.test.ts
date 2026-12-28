import { useXoProxyForceUpgrade } from '@/modules/proxy/composables/use-xo-proxy-force-upgrade.composable.ts'
import { useXoProxyUpgradeJob } from '@/modules/proxy/jobs/xo-proxy-upgrade.job.ts'
import type { FrontXoProxy } from '@/modules/proxy/remote-resources/use-xo-proxy-collection.ts'
import { createJobStub } from '@/test/create-job-result.ts'
import { createTwoProxies } from '@/test/create-proxy.ts'
import { t } from '@/test/i18n.ts'
import { mockOverlay, overlayMock } from '@/test/mock-overlay.ts'
import { mountComposable } from '@/test/mount-composable.ts'

const upgradeJob = createJobStub(useXoProxyUpgradeJob)

mockOverlay()

beforeEach(() => {
  upgradeJob.reset()
  overlayMock.reset()
})

const [firstProxy, secondProxy] = createTwoProxies()

function mountForceUpgrade(proxies: FrontXoProxy[]) {
  return mountComposable(() => useXoProxyForceUpgrade(() => proxies)).wrapper.vm
}

it('forces the upgrade', () => {
  mountForceUpgrade([firstProxy])

  expect(upgradeJob.use).toHaveBeenCalledWith(expect.anything(), { force: true })
})

it('reflects the state of the job', () => {
  upgradeJob.setState({ canRun: false, errorMessage: t('job:proxy-upgrade:force-needs-vm') })

  expect(mountForceUpgrade([firstProxy]).forceUpgradeAction).toMatchObject({
    disabled: true,
    hint: t('job:proxy-upgrade:force-needs-vm'),
  })
})

it.each([
  { case: 'a single proxy', proxies: [firstProxy] },
  { case: 'several proxies', proxies: [firstProxy, secondProxy] },
])('warns before forcing the upgrade of $case', ({ proxies }) => {
  mountForceUpgrade(proxies).forceUpgradeAction.onClick?.()

  expect(overlayMock.getOverlay().open).toHaveBeenCalledWith({
    props: {
      accent: 'warning',
      icon: 'status:warning-picto',
      object: 'proxy',
      action: 'force-upgrade',
      proxyCount: proxies.length,
      proxyName: firstProxy.name,
    },
    events: { onConfirm: expect.any(Function) },
  })
})

it('runs the job detached once confirmed, so the modal closes right away', () => {
  mountForceUpgrade([firstProxy]).forceUpgradeAction.onClick?.()

  overlayMock.confirmOpened()

  expect(upgradeJob.run).toHaveBeenCalledWith({ detached: true })
})
