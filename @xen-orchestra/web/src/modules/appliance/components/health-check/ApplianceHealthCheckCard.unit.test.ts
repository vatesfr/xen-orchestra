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

it('tells the health check is not available in XO 6 yet', () => {
  expect(mountCard().get('.typo-h3').text()).toBe(t('appliance:health-check-not-in-xo-6-yet'))
})

it('tells to use XO 5 until then', () => {
  expect(mountCard().get('.description').text()).toBe(t('appliance:health-check-building-use-xo-5'))
})

it('links to the XO 5 support page', () => {
  expect(findLinks(mountCard())).toEqual([
    [t('appliance:open-health-check-in-xo-5'), 'https://xo5.example.com/#/xoa/support'],
  ])
})
