import MenuItem from '@core/components/menu/MenuItem.vue'
import VtsHeaderCell from '@core/components/table/cells/VtsHeaderCell.vue'
import UiColumnHeader from '@core/components/ui/column-header/UiColumnHeader.vue'
import { provideColumnSortControl } from '@core/packages/table/column-sort-control.ts'
import type { ColumnSortDirection } from '@core/packages/table/types.ts'
import { mountWithSetup, mountWithSetupResult } from '@core-test/mount-with-setup.ts'
import { flushPromises, type VueWrapper } from '@vue/test-utils'
import { computed, h, ref } from 'vue'

function mountSortableHeaderCell(initialDirection?: ColumnSortDirection) {
  const direction = ref(initialDirection)
  const sort = vi.fn()

  const { wrapper, result } = mountWithSetupResult(() => {
    const { isRendered } = provideColumnSortControl({
      direction: computed(() => direction.value),
      sort,
    })

    return {
      result: { isRendered },
      render: () => h('table', [h('thead', [h('tr', [h(VtsHeaderCell, { class: 'custom' }, () => 'Name')])])]),
    }
  })

  async function openMenu() {
    await wrapper.get('button').trigger('click')
    await flushPromises()
  }

  return { wrapper, sort, isRendered: result.isRendered, openMenu }
}

function findMenuItem(wrapper: VueWrapper, label: string) {
  const menuItem = wrapper.findAllComponents(MenuItem).find(item => item.text() === label)

  if (menuItem === undefined) {
    throw new Error(`No menu item "${label}"`)
  }

  return menuItem
}

describe('VtsHeaderCell', () => {
  describe('outside the head of a sortable column', () => {
    it('renders a header that is not interactive, with its attributes', () => {
      const wrapper = mountWithSetup(
        () => () => h('table', [h('thead', [h('tr', [h(VtsHeaderCell, { class: 'custom' }, () => 'Name')])])])
      )

      const header = wrapper.getComponent(UiColumnHeader)

      expect(header.props('interactive')).toBe(false)
      expect(header.find('button').exists()).toBe(false)
      expect(header.classes()).toContain('custom')
      expect(header.attributes('aria-sort')).toBeUndefined()
    })
  })

  describe('in the head of a sortable column', () => {
    it('renders an interactive header, with its attributes', () => {
      const { wrapper } = mountSortableHeaderCell()

      const header = wrapper.getComponent(UiColumnHeader)

      expect(header.props('interactive')).toBe(true)
      expect(header.classes()).toContain('custom')
      expect(header.get('button').attributes('aria-haspopup')).toBe('menu')
    })

    it('tells that it renders the sort control', () => {
      const { isRendered } = mountSortableHeaderCell()

      expect(isRendered()).toBe(true)
    })

    it('shows no direction while the rows are not sorted by its column', () => {
      const { wrapper } = mountSortableHeaderCell()

      const header = wrapper.getComponent(UiColumnHeader)

      expect(header.props('icon')).toBeUndefined()
      expect(header.attributes('aria-sort')).toBeUndefined()
    })

    it.each([
      { direction: 'asc' as const, icon: 'fa:arrow-down', ariaSort: 'ascending' },
      { direction: 'desc' as const, icon: 'fa:arrow-up', ariaSort: 'descending' },
    ])('shows the $direction direction of its column', ({ direction, icon, ariaSort }) => {
      const { wrapper } = mountSortableHeaderCell(direction)

      const header = wrapper.getComponent(UiColumnHeader)

      expect(header.props('icon')).toBe(icon)
      expect(header.attributes('aria-sort')).toBe(ariaSort)
    })

    it.each([
      { direction: undefined, checked: ['false', 'false'] },
      { direction: 'asc' as const, checked: ['true', 'false'] },
      { direction: 'desc' as const, checked: ['false', 'true'] },
    ])('exposes the direction $direction as the checked radio item of its menu', async ({ direction, checked }) => {
      const { wrapper, openMenu } = mountSortableHeaderCell(direction)

      await openMenu()

      const radioItems = ['Sort ascending', 'Sort descending'].map(label =>
        findMenuItem(wrapper, label).get('[role="menuitemradio"]')
      )

      expect(radioItems.map(radioItem => radioItem.attributes('aria-checked'))).toEqual(checked)
    })

    it.each([
      { label: 'Sort ascending', direction: 'asc' },
      { label: 'Sort descending', direction: 'desc' },
    ])('sorts its column in the $direction direction from "$label"', async ({ label, direction }) => {
      const { wrapper, sort, openMenu } = mountSortableHeaderCell()

      await openMenu()
      await findMenuItem(wrapper, label).get('[role="menuitemradio"]').trigger('click')
      await flushPromises()

      expect(sort).toHaveBeenCalledExactlyOnceWith(direction)
    })
  })
})
