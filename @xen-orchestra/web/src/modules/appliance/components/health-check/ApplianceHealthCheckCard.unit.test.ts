import ApplianceHealthCheckCard from '@/modules/appliance/components/health-check/ApplianceHealthCheckCard.vue'
import { findCardTitleLabel } from '@/test/find-card-title.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import { mockXoRoutes } from '@/test/mock-xo-routes.ts'
import { findLinks } from '@core-test/find-links.ts'
import { mount } from '@vue/test-utils'

mockXoRoutes()

function mountCard() {
  return mount(ApplianceHealthCheckCard, { global: createGlobalTestConfig() })
}

it('shows its title', () => {
  expect(findCardTitleLabel(mountCard())).toBe(t('appliance:health-check'))
})

it('tells the health check runs in XO 5', () => {
  expect(mountCard().get('.hint').text()).toBe(t('appliance:health-check-in-xo-5'))
})

it('links to the XO 5 support page', () => {
  expect(findLinks(mountCard())).toEqual([[t('appliance:run-in-xo-5'), 'https://xo5.example.com/#/xoa/support']])
})
