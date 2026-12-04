import ApplianceUpgradeButton from '@/modules/appliance/components/actions/upgrade/ApplianceUpgradeButton.vue'
import { useInstallUpdate } from '@/modules/appliance/composables/use-install-update.composable.ts'
import { createJobStub } from '@/test/create-job-result.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import UiButton from '@core/components/ui/button/UiButton.vue'
import { mount } from '@vue/test-utils'

// The composable runs the snapshot and the upgrade jobs, which call the REST API
const installUpdate = createJobStub(useInstallUpdate, result => ({
  openInstallUpdateDrawer: result.run,
  isInstallingUpdate: result.isRunning,
}))

beforeEach(() => {
  installUpdate.reset()
})

function mountButton() {
  return mount(ApplianceUpgradeButton, { global: createGlobalTestConfig() })
}

it('offers to install the update', () => {
  const button = mountButton().getComponent(UiButton)

  expect(button.text()).toBe(t('action:install-update'))
  expect(button.props('leftIcon')).toBe('action:download')
})

it('opens the drawer when clicking the button', async () => {
  await mountButton().getComponent(UiButton).trigger('click')

  expect(installUpdate.run).toHaveBeenCalledOnce()
})

it('shows the button as busy while an update is being installed', () => {
  installUpdate.setState({ isRunning: true })

  expect(mountButton().getComponent(UiButton).props('busy')).toBe(true)
})

it('shows the button as idle while nothing is being installed', () => {
  expect(mountButton().getComponent(UiButton).props('busy')).toBe(false)
})
