import InstallUpdateDrawer from '@/modules/appliance/components/drawer/InstallUpdateDrawer.vue'
import { useXoPendingTaskCount } from '@/modules/task/composables/xo-pending-task-count.composable.ts'
import { XO_LINKS } from '@/shared/constants.ts'
import { cancelDrawer, findDrawerButtonLabels, submitDrawer } from '@/test/drawer.ts'
import { findLabelledValues } from '@/test/find-rendered-values.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import { mockedExport } from '@/test/spy-on-module.ts'
import { findAccentedTags } from '@core-test/find-accented-labels.ts'
import { findLinks } from '@core-test/find-links.ts'
import { mount } from '@vue/test-utils'
import { ref } from 'vue'

type InstallUpdateDrawerProps = {
  channel: string
  currentVersion?: string
  nextVersion?: string
}

const VERSIONS: InstallUpdateDrawerProps = { channel: 'stable', currentVersion: '5.100.0', nextVersion: '5.101.0' }

const pendingTaskCountComposable = mockedExport(useXoPendingTaskCount)

const pendingTaskCount = ref(0)

const isPendingTaskCountKnown = ref(true)

beforeEach(() => {
  pendingTaskCount.value = 0
  isPendingTaskCountKnown.value = true
  pendingTaskCountComposable.mockReturnValue({ pendingTaskCount, isPendingTaskCountKnown })
})

function mountDrawer(props: Partial<InstallUpdateDrawerProps> = {}) {
  return mount(InstallUpdateDrawer, {
    props: { ...VERSIONS, ...props },
    global: createGlobalTestConfig(),
    attachTo: document.body,
  })
}

describe('title', () => {
  it('names the version to install', () => {
    expect(mountDrawer().get('.ui-drawer .header').text()).toBe(t('appliance:install-version', { version: '5.101.0' }))
  })

  it('stays generic while the next version is unknown', () => {
    expect(mountDrawer({ nextVersion: undefined }).get('.ui-drawer .header').text()).toBe(t('action:install-update'))
  })
})

describe('running tasks', () => {
  it('warns about nothing while no task is running', () => {
    expect(mountDrawer().find('.ui-alert.accent--warning').exists()).toBe(false)
  })

  it('warns that the running tasks will fail, with a link to them', () => {
    pendingTaskCount.value = 2

    const alertText = mountDrawer().get('.ui-alert.accent--warning').text()

    expect(alertText).toContain(t('appliance:running-tasks-will-fail', 2))
    expect(alertText).toContain(t('appliance:wait-for-tasks-or-install-now', 2))
    expect(alertText).toContain(t('action:see-running-tasks'))
  })

  it('suggests waiting for the only running task in the singular', () => {
    pendingTaskCount.value = 1

    const alertText = mountDrawer().get('.ui-alert.accent--warning').text()

    expect(alertText).toContain(t('appliance:wait-for-tasks-or-install-now', 1))
  })

  it('warns without a count while the count is unknown', () => {
    pendingTaskCount.value = 1
    isPendingTaskCountKnown.value = false

    const alertText = mountDrawer().get('.ui-alert.accent--warning').text()

    expect(alertText).toContain(t('appliance:running-tasks-may-fail'))
    expect(alertText).not.toContain(t('appliance:running-tasks-will-fail', 1))
    expect(alertText).toContain(t('appliance:wait-for-tasks-or-install-now', 2))
    expect(alertText).toContain(t('action:see-running-tasks'))
  })
})

describe('summary', () => {
  it('shows the installed version, the new one and the channel', () => {
    expect(findLabelledValues(mountDrawer())).toEqual({
      [t('appliance:installed-version')]: '5.100.0',
      [t('appliance:new-version')]: '5.101.0',
      [t('appliance:release-channel')]: 'stable',
    })
  })

  it('links to what is new in the next version', () => {
    expect(findLinks(mountDrawer())).toEqual([
      [t('appliance:whats-new-in', { version: '5.101.0' }), XO_LINKS.CHANGELOG],
    ])
  })

  it('offers no link while the next version is unknown', () => {
    expect(findLinks(mountDrawer({ nextVersion: undefined }))).toEqual([])
  })
})

it('offers to cancel or to install the update', () => {
  expect(findDrawerButtonLabels(mountDrawer())).toEqual([t('cancel'), t('action:install-update')])
})

it('cancels from the cancel button', async () => {
  const wrapper = mountDrawer()

  await cancelDrawer(wrapper)

  expect(wrapper.emitted('cancel')).toHaveLength(1)
  expect(wrapper.emitted('confirm')).toBeUndefined()
})

it('recommends taking a snapshot', () => {
  expect(findAccentedTags(mountDrawer())).toEqual([{ label: t('recommended'), accent: 'info' }])
})

it('confirms without snapshot by default', async () => {
  const wrapper = mountDrawer()

  await submitDrawer(wrapper)

  expect(wrapper.emitted('confirm')).toEqual([[{ snapshot: false }]])
})

it('confirms with a snapshot once checked', async () => {
  const wrapper = mountDrawer()
  await wrapper.get('.ui-rich-checkbox input[type="checkbox"]').setValue(true)

  await submitDrawer(wrapper)

  expect(wrapper.emitted('confirm')).toEqual([[{ snapshot: true }]])
})
