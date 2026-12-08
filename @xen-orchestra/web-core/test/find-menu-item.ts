import MenuItem from '@core/components/menu/MenuItem.vue'
import type { VueWrapper } from '@vue/test-utils'

export function findMenuItem(wrapper: Pick<VueWrapper, 'findAllComponents'>, label: string) {
  const menuItem = wrapper.findAllComponents(MenuItem).find(item => item.text() === label)

  if (menuItem === undefined) {
    throw new Error(`No menu item "${label}"`)
  }

  return menuItem
}
