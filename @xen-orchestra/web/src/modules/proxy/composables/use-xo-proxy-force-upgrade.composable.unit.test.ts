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
  { case: 'a single proxy by its name', proxies: [firstProxy], titleArgs: { n: 1, name: firstProxy.name } },
  { case: 'several proxies by their number', proxies: [firstProxy, secondProxy], titleArgs: { n: 2 } },
])('warns before forcing the upgrade of $case', ({ proxies, titleArgs }) => {
  mountForceUpgrade(proxies).forceUpgradeAction.onClick?.()

  expect(overlayMock.getOverlay().open).toHaveBeenCalledWith({
    props: {
      accent: 'warning',
      icon: 'status:warning-picto',
      title: t('modal:proxy-force-upgrade-title', titleArgs),
      description: t('modal:proxy-force-upgrade-message', { n: proxies.length }),
      confirmLabel: t('action:force-upgrade'),
    },
  })
})

it('runs the job detached once confirmed, so the modal closes right away', () => {
  mountForceUpgrade([firstProxy])

  overlayMock.getOverlay<{ events: { onConfirm: () => unknown } }>().events.onConfirm()

  expect(upgradeJob.run).toHaveBeenCalledWith({ detached: true })
})
