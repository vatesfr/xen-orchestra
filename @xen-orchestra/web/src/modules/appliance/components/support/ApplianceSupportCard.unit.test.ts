import ApplianceExportSupportBundleButton from '@/modules/appliance/components/actions/export-support-bundle/ApplianceExportSupportBundleButton.vue'
import ApplianceSupportCard from '@/modules/appliance/components/support/ApplianceSupportCard.vue'
import { findCardTitleLabel } from '@/test/find-card-title.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import { mount } from '@vue/test-utils'

it('offers to export a support bundle', () => {
  const wrapper = mount(ApplianceSupportCard, {
    global: createGlobalTestConfig({ stubs: { ApplianceExportSupportBundleButton: true } }),
  })

  expect(findCardTitleLabel(wrapper)).toBe(t('support'))
  expect(wrapper.findComponent(ApplianceExportSupportBundleButton).exists()).toBe(true)
})
