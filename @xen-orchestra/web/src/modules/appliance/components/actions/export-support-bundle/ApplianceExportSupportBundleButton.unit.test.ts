import ApplianceExportSupportBundleButton from '@/modules/appliance/components/actions/export-support-bundle/ApplianceExportSupportBundleButton.vue'
import { useExportSupportBundle } from '@/modules/appliance/composables/use-export-support-bundle.composable.ts'
import { createJobStub } from '@/test/create-job-result.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import UiButton from '@core/components/ui/button/UiButton.vue'
import { mount } from '@vue/test-utils'

const exportBundle = createJobStub(useExportSupportBundle, result => ({
  openExportSupportBundleDrawer: result.run,
  isExportingSupportBundle: result.isRunning,
}))

beforeEach(() => {
  exportBundle.reset()
})

function mountButton() {
  return mount(ApplianceExportSupportBundleButton, { global: createGlobalTestConfig() }).getComponent(UiButton)
}

it('opens the drawer when clicking the button', async () => {
  const button = mountButton()
  expect(button.text()).toBe(t('action:export-support-bundle'))

  await button.trigger('click')

  expect(exportBundle.run).toHaveBeenCalledOnce()
})

it('shows the button as busy during the export', () => {
  exportBundle.setState({ isRunning: true })

  expect(mountButton().props('busy')).toBe(true)
})
