import AppHeaderMenu from '@/modules/navigation/components/AppHeaderMenu.vue'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import { mockXoRoutes } from '@/test/mock-xo-routes.ts'
import { mockXoVmCollection } from '@/test/mock-xo-vm-collection.ts'
import { findLinks } from '@core-test/find-links.ts'
import { clickMenuItem, openMoreActions } from '@core-test/menu.ts'
import { findMobileMenuPanel, findMobileMenuTitle } from '@core-test/mobile-menu.ts'
import { mount, type VueWrapper } from '@vue/test-utils'

mockXoRoutes()

mockXoVmCollection()

async function mountMenu({ isOpen = true } = {}) {
  const wrapper = mount(AppHeaderMenu, { global: createGlobalTestConfig() })

  if (isOpen) {
    await openMoreActions(wrapper)
  }

  return wrapper
}

function findMenuLinks(wrapper: VueWrapper) {
  return findLinks(findMobileMenuPanel(wrapper), '.menu-item a')
}

async function openThirdParties(wrapper: VueWrapper) {
  await clickMenuItem(findMobileMenuPanel(wrapper), t('third-parties'))
}

it('stays closed until the more actions button is clicked', async () => {
  const wrapper = await mountMenu({ isOpen: false })

  expect(findMobileMenuPanel(wrapper).exists()).toBe(false)
})

it('lists the link to XO 5 and the third party apps', async () => {
  const wrapper = await mountMenu()

  expect(findMobileMenuTitle(wrapper)).toBe(t('more-actions'))
  expect(findMenuLinks(wrapper)).toEqual([[t('action:open-app', { name: t('xo-5') }), 'https://xo5.example.com/#/']])
  expect(findMobileMenuPanel(wrapper).text()).toContain(t('third-parties'))
})

it('opens the third party apps in place', async () => {
  const wrapper = await mountMenu()

  await openThirdParties(wrapper)

  expect(findMobileMenuTitle(wrapper)).toBe(t('third-parties'))
  expect(findMenuLinks(wrapper)).toEqual([
    [t('action:install-app', { name: 'DC Scope' }), 'https://xo5.example.com/#/hub/recipes'],
    [t('action:install-app', { name: 'DC Netscope' }), 'https://xo5.example.com/#/hub/recipes'],
  ])
})
