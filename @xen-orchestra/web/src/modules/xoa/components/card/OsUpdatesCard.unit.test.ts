import type { FrontXoTask } from '@/modules/task/remote-resources/use-xo-task-collection.ts'
import { getTaskRoute } from '@/modules/task/utils/xo-task.util.ts'
import OsUpdatesCard from '@/modules/xoa/components/card/OsUpdatesCard.vue'
import { createTask } from '@/test/create-task.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import VtsStateHeroIllustration from '@core/components/state-hero/VtsStateHeroIllustration.vue'
import UiAlert from '@core/components/ui/alert/UiAlert.vue'
import UiButton from '@core/components/ui/button/UiButton.vue'
import UiLink from '@core/components/ui/link/UiLink.vue'
import UiProgressBar from '@core/components/ui/progress-bar/UiProgressBar.vue'
import { formatSize } from '@core/utils/size.util.ts'
import { findAccentedTags } from '@core-test/find-accented-labels.ts'
import { mount } from '@vue/test-utils'

type CardProps = InstanceType<typeof OsUpdatesCard>['$props']

// 47 updates listed, nothing else going on
function mountCard(props: Partial<CardProps> = {}) {
  return mount(OsUpdatesCard, {
    props: {
      checking: false,
      checkFailed: false,
      updatesListed: true,
      packageCount: 47,
      securityUpdateCount: 41,
      downloadSize: 97_200_000,
      isRebootRequired: false,
      rebootRequiredPackages: [],
      rebooting: false,
      ...props,
    },
    global: createGlobalTestConfig(),
  })
}

function createUpgradeTask(overrides: Partial<FrontXoTask>) {
  return createTask({ properties: { name: 'REST API: upgrade packages' }, ...overrides })
}

function findAlertAccents(wrapper: ReturnType<typeof mountCard>) {
  return wrapper.findAllComponents(UiAlert).map(alert => alert.props('accent'))
}

function getButton(wrapper: ReturnType<typeof mountCard>, label: string) {
  const button = wrapper.findAllComponents(UiButton).find(button => button.text() === label)

  if (button === undefined) {
    throw new Error(`no "${label}" button`)
  }

  return button
}

it('tells an upgrade is available, with what there is to download', () => {
  const wrapper = mountCard()

  expect(findAccentedTags(wrapper)).toEqual([{ label: t('os-updates:upgrade-available'), accent: 'info' }])
  expect(wrapper.text()).toContain(t('os-updates:n-with-download-size', { n: 47, size: formatSize(97_200_000, 1) }))
  expect(findAlertAccents(wrapper)).toEqual([])
  expect(wrapper.findComponent(VtsStateHeroIllustration).exists()).toBe(false)
})

it('shows the packages as up to date once nothing is left to do', () => {
  const wrapper = mountCard({ packageCount: 0, securityUpdateCount: 0, downloadSize: 0 })

  expect(findAccentedTags(wrapper)).toEqual([{ label: t('up-to-date'), accent: 'success' }])
  expect(wrapper.findComponent(VtsStateHeroIllustration).exists()).toBe(true)
  expect(wrapper.text()).toContain(t('os-updates:packages-up-to-date'))
  expect(wrapper.text()).not.toContain(t('os-updates:updates-available'))
})

it('shows the progress of a running upgrade instead of the figures', () => {
  const wrapper = mountCard({
    lastUpgradeTask: createUpgradeTask({
      status: 'pending',
      properties: { progress: 40.4 },
      infos: [
        { message: 'Installing dbus (amd64)', data: undefined },
        { message: 'Installing libc-bin (amd64)', data: undefined },
      ],
    }),
  })

  expect(findAccentedTags(wrapper)).toEqual([{ label: t('in-progress'), accent: 'info' }])
  expect(wrapper.getComponent(UiProgressBar).props()).toMatchObject({
    fillWidth: '40%',
    legend: { label: 'Installing libc-bin (amd64)', value: t('n-percent', { n: 40 }) },
  })
  expect(wrapper.text()).not.toContain(t('os-updates:updates-available'))
})

it('asks for the reboot the upgraded packages need', async () => {
  const wrapper = mountCard({
    packageCount: 0,
    securityUpdateCount: 0,
    isRebootRequired: true,
    rebootRequiredPackages: ['dbus', 'libc6'],
  })

  expect(findAccentedTags(wrapper)).toEqual([{ label: t('os-updates:reboot-required'), accent: 'warning' }])
  expect(findAlertAccents(wrapper)).toEqual(['warning'])
  expect(wrapper.text()).toContain(t('os-updates:reboot-required-packages', { packages: 'dbus, libc6' }, 2))
  // a reboot is left to do: not "up to date" yet
  expect(wrapper.findComponent(VtsStateHeroIllustration).exists()).toBe(false)

  await getButton(wrapper, t('action:reboot-server')).trigger('click')

  expect(wrapper.emitted('reboot')).toHaveLength(1)
})

it('tells why the reboot was refused', () => {
  const wrapper = mountCard({ isRebootRequired: true, rebootErrorMessage: 'a package operation is in progress' })

  expect(wrapper.text()).toContain('a package operation is in progress')
})

it('tells the last upgrade failed, with its error and a link to its task', () => {
  const failedTask = createUpgradeTask({
    status: 'failure',
    end: 1_760_000_100_000,
    result: { message: 'apt-get failed with exit code 100' },
  })

  const wrapper = mountCard({ packageCount: 29, lastUpgradeTask: failedTask })

  expect(findAccentedTags(wrapper)).toEqual([{ label: t('failed'), accent: 'danger' }])
  expect(findAlertAccents(wrapper)).toEqual(['danger'])
  expect(wrapper.text()).toContain('apt-get failed with exit code 100')
  expect(wrapper.getComponent(UiLink).props('to')).toEqual(getTaskRoute(failedTask.id))
})

it('tells the check failed and offers to check again, the last known figures kept', async () => {
  const wrapper = mountCard({ checkFailed: true, checkErrorMessage: 'mirror unreachable' })

  // nothing is known for sure: no tag
  expect(findAccentedTags(wrapper)).toEqual([])
  expect(findAlertAccents(wrapper)).toEqual(['danger'])
  expect(wrapper.text()).toContain('mirror unreachable')
  expect(wrapper.text()).toContain(t('os-updates:updates-available'))

  await getButton(wrapper, t('action:check-again')).trigger('click')

  expect(wrapper.emitted('checkAgain')).toHaveLength(1)
})

it('shows no figure when the updates could not be listed', () => {
  const wrapper = mountCard({ checkFailed: true, updatesListed: false, packageCount: 0 })

  expect(wrapper.text()).not.toContain(t('os-updates:updates-available'))
  expect(wrapper.findComponent(VtsStateHeroIllustration).exists()).toBe(false)
})

it('only tells it is checking while it checks', () => {
  const wrapper = mountCard({ checking: true, isRebootRequired: true })

  expect(findAccentedTags(wrapper)).toEqual([])
  expect(findAlertAccents(wrapper)).toEqual([])
  expect(wrapper.text()).toContain(t('status:checking'))
  expect(wrapper.text()).not.toContain(t('os-updates:updates-available'))
})
