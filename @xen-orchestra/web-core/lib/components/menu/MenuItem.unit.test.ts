import MenuItem from '@core/components/menu/MenuItem.vue'
import MenuTrigger from '@core/components/menu/MenuTrigger.vue'
import { createGlobalTestConfig } from '@core-test/create-global-test-config.ts'
import { t } from '@core-test/i18n.ts'
import { mount } from '@vue/test-utils'

function mountMenuItem({ restricted = false }: { restricted?: boolean } = {}) {
  const onClick = vi.fn()

  const wrapper = mount(MenuItem, {
    global: createGlobalTestConfig(),
    props: { accent: 'neutral', restricted, onClick },
    slots: { default: 'Delete' },
  })

  return { wrapper, onClick }
}

it('shows the permission reason only when restricted', () => {
  const restrictedMenuItem = mountMenuItem({ restricted: true })
  const menuItem = mountMenuItem()

  expect(restrictedMenuItem.wrapper.get('.em-dash-prefix').text()).toBe(t('permission-required'))
  expect(menuItem.wrapper.find('.em-dash-prefix').exists()).toBe(false)
})

it('is disabled when restricted', () => {
  const restrictedMenuItem = mountMenuItem({ restricted: true })
  const menuItem = mountMenuItem()

  expect(restrictedMenuItem.wrapper.getComponent(MenuTrigger).props('disabled')).toBe(true)
  expect(menuItem.wrapper.getComponent(MenuTrigger).props('disabled')).toBe(false)
})

it('runs its click handler only when not restricted', async () => {
  const restrictedMenuItem = mountMenuItem({ restricted: true })
  const menuItem = mountMenuItem()

  await restrictedMenuItem.wrapper.getComponent(MenuTrigger).trigger('click')
  await menuItem.wrapper.getComponent(MenuTrigger).trigger('click')

  expect(restrictedMenuItem.onClick).not.toHaveBeenCalled()
  expect(menuItem.onClick).toHaveBeenCalledTimes(1)
})
