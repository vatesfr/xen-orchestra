import { usePoolConnection } from '@/modules/pool/composables/use-pool-connection.composable.ts'
import SiteHeader from '@/modules/site/components/SiteHeader.vue'
import { createJobStub } from '@/test/create-job-result.ts'
import { t } from '@/test/i18n.ts'
import { currentUserMock, mockXoCurrentUser } from '@/test/mock-xo-current-user.ts'
import { mountWithProps } from '@/test/mount-with-props.ts'
import VtsActionsMenu from '@core/components/menu/VtsActionsMenu.vue'
import UiTabItem from '@core/components/ui/tab-item/UiTabItem.vue'
import { getUiButton } from '@core-test/get-button.ts'

mockXoCurrentUser()

const poolConnection = createJobStub(usePoolConnection, result => ({
  openPoolConnectionDrawer: result.run,
  isConnectingPool: result.isRunning,
}))

beforeEach(() => {
  poolConnection.reset()
  currentUserMock.reset()
})

function findTabLabels() {
  const wrapper = mountWithProps(SiteHeader, {})

  return wrapper.findAllComponents(UiTabItem).map(tab => tab.text())
}

function getConnectPoolButton() {
  return getUiButton(mountWithProps(SiteHeader, {}), t('action:connect-pool'))
}

it('offers to connect a pool', () => {
  expect(getConnectPoolButton().props('leftIcon')).toBe('fa:plus')
})

it('opens the pool connection drawer when clicking the button', async () => {
  await getConnectPoolButton().trigger('click')

  expect(poolConnection.run).toHaveBeenCalledOnce()
})

it('shows the button as busy while a pool is being connected', () => {
  poolConnection.setState({ isRunning: true })

  expect(getConnectPoolButton().props('busy')).toBe(true)
})

// The tests run on a sources build: VITE_XOA_BUILD is not set
it('does not offer the more actions menu outside an XOA build', () => {
  const wrapper = mountWithProps(SiteHeader, {})

  expect(wrapper.findComponent(VtsActionsMenu).exists()).toBe(false)
})

it('shows every tab to an admin', () => {
  expect(findTabLabels()).toEqual([t('dashboard'), t('tasks'), t('pools'), t('hosts'), t('vms')])
})

it('hides the dashboard tab from a non-admin user', () => {
  currentUserMock.setAdmin(false)

  expect(findTabLabels()).toEqual([t('tasks'), t('pools'), t('hosts'), t('vms')])
})
