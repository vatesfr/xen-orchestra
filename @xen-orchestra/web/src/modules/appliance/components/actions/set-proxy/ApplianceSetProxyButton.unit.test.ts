import ApplianceSetProxyButton from '@/modules/appliance/components/actions/set-proxy/ApplianceSetProxyButton.vue'
import { useSetProxy } from '@/modules/appliance/composables/use-set-proxy.composable.ts'
import { createJobStub } from '@/test/create-job-result.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import UiButton from '@core/components/ui/button/UiButton.vue'
import { mount } from '@vue/test-utils'

// The composable runs the job setting the proxy, which calls the REST API
const setProxy = createJobStub(useSetProxy, result => ({
  openSetProxyDrawer: result.run,
  isSettingProxy: result.isRunning,
}))

beforeEach(() => {
  setProxy.reset()
})

function mountButton() {
  return mount(ApplianceSetProxyButton, { global: createGlobalTestConfig() }).getComponent(UiButton)
}

it('offers to set a proxy', () => {
  const button = mountButton()

  expect(button.text()).toBe(t('action:set-proxy'))
  expect(button.props('leftIcon')).toBe('action:edit')
})

it('opens the drawer when clicking the button', async () => {
  await mountButton().trigger('click')

  expect(setProxy.run).toHaveBeenCalledOnce()
})

it('shows the button as busy while the proxy is being set', () => {
  setProxy.setState({ isRunning: true })

  expect(mountButton().props('busy')).toBe(true)
})
