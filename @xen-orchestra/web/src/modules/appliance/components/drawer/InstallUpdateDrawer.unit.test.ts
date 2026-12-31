import InstallUpdateDrawer from '@/modules/appliance/components/drawer/InstallUpdateDrawer.vue'
import { XO_LINKS } from '@/shared/constants.ts'
import { cancelDrawer, findDrawerButtonLabels, submitDrawer } from '@/test/drawer.ts'
import { findLabelledValues } from '@/test/find-rendered-values.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import UiAlert from '@core/components/ui/alert/UiAlert.vue'
import UiRichCheckbox from '@core/components/ui/rich-checkbox/UiRichCheckbox.vue'
import { findAccentedTags } from '@core-test/find-accented-labels.ts'
import { findLinks } from '@core-test/find-links.ts'
import { mount, type VueWrapper } from '@vue/test-utils'

type InstallUpdateDrawerProps = {
  channel: string
  changelogUrl: string
  pendingTaskCount: number
  isPendingTaskCountKnown: boolean
  currentVersion?: string
  nextVersion?: string
  snapshotErrorMessage?: string
}

const CHANGELOG_URL = `${XO_LINKS.CHANGELOG}#stable`

const DEFAULT_PROPS: InstallUpdateDrawerProps = {
  channel: 'stable',
  changelogUrl: CHANGELOG_URL,
  pendingTaskCount: 0,
  isPendingTaskCountKnown: true,
  currentVersion: '5.100.0',
  nextVersion: '5.101.0',
}

function mountDrawer(props: Partial<InstallUpdateDrawerProps> = {}) {
  return mount(InstallUpdateDrawer, {
    props: { ...DEFAULT_PROPS, ...props },
    global: createGlobalTestConfig(),
    attachTo: document.body,
  })
}

function findWarningAlert(wrapper: VueWrapper) {
  return wrapper.findAllComponents(UiAlert).find(alert => alert.props('accent') === 'warning')
}

function getWarningAlertText(wrapper: VueWrapper) {
  const alert = findWarningAlert(wrapper)

  if (alert === undefined) {
    throw new Error('No warning alert')
  }

  return alert.text()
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
    expect(findWarningAlert(mountDrawer())).toBeUndefined()
  })

  it('warns that the running tasks will fail, with a link to them', () => {
    const alertText = getWarningAlertText(mountDrawer({ pendingTaskCount: 2 }))

    expect(alertText).toContain(t('appliance:n-running-tasks-will-fail', 2))
    expect(alertText).toContain(t('appliance:wait-for-n-tasks-or-install-now', 2))
    expect(alertText).toContain(t('action:see-running-tasks'))
  })

  it('suggests waiting for the only running task in the singular', () => {
    const alertText = getWarningAlertText(mountDrawer({ pendingTaskCount: 1 }))

    expect(alertText).toContain(t('appliance:wait-for-n-tasks-or-install-now', 1))
  })

  it('warns without a count while the count is unknown', () => {
    const alertText = getWarningAlertText(mountDrawer({ pendingTaskCount: 1, isPendingTaskCountKnown: false }))

    expect(alertText).toContain(t('appliance:running-tasks-may-fail'))
    expect(alertText).not.toContain(t('appliance:n-running-tasks-will-fail', 1))
    expect(alertText).toContain(t('appliance:wait-for-running-tasks-or-install-now'))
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
    expect(findLinks(mountDrawer())).toEqual([[t('appliance:whats-new-in', { version: '5.101.0' }), CHANGELOG_URL]])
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

it('prevents the snapshot, with the reason, when it cannot be taken', () => {
  const checkbox = mountDrawer({ snapshotErrorMessage: 'The XOA VM is unknown' }).getComponent(UiRichCheckbox)

  expect(checkbox.props()).toMatchObject({ disabled: true, disabledReason: 'The XOA VM is unknown' })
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
