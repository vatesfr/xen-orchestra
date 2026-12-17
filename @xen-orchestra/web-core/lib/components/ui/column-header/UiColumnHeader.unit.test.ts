import UiColumnHeader, { type ColumnHeaderProps } from '@core/components/ui/column-header/UiColumnHeader.vue'
import { mountWithSetup } from '@core-test/mount-with-setup.ts'
import { h } from 'vue'

function mountColumnHeader(props: ColumnHeaderProps) {
  return mountWithSetup(() => () => h(UiColumnHeader, props, () => 'Name'), {
    attachTo: document.createElement('tr'),
  }).getComponent(UiColumnHeader)
}

describe('UiColumnHeader', () => {
  describe('not interactive', () => {
    it('renders its content in a column header, without button', () => {
      const wrapper = mountColumnHeader({ interactive: false })

      expect(wrapper.element.tagName).toBe('TH')
      expect(wrapper.attributes('scope')).toBe('col')
      expect(wrapper.text()).toBe('Name')
      expect(wrapper.find('button').exists()).toBe(false)
    })

    it('refuses the props of the button', () => {
      // @ts-expect-error a header that is not interactive has no button to select
      mountColumnHeader({ interactive: false, selected: true })
    })
  })

  describe('interactive', () => {
    it('renders its content in a button of the column header', () => {
      const wrapper = mountColumnHeader({ interactive: true })

      expect(wrapper.classes()).toContain('interactive')
      expect(wrapper.get('button').text()).toBe('Name')
      expect(wrapper.get('button').attributes('type')).toBe('button')
    })

    it('binds the button attributes to the button', async () => {
      const onClick = vi.fn()

      const wrapper = mountColumnHeader({
        interactive: true,
        buttonAttrs: { 'aria-haspopup': 'menu', onClick },
      })

      await wrapper.get('button').trigger('click')

      expect(wrapper.get('button').attributes('aria-haspopup')).toBe('menu')
      expect(onClick).toHaveBeenCalledOnce()
    })

    it.each([true, false])('marks the button as selected: %s', selected => {
      const wrapper = mountColumnHeader({ interactive: true, selected })

      expect(wrapper.get('button').classes('selected')).toBe(selected)
    })

    it('disables the button', () => {
      const wrapper = mountColumnHeader({ interactive: true, disabled: true })

      expect(wrapper.get('button').attributes('disabled')).toBeDefined()
    })

    it.each([{ icon: 'fa:arrow-down' as const }, { icon: undefined }])(
      'keeps the space of the icon (icon: $icon)',
      ({ icon }) => {
        const wrapper = mountColumnHeader({ interactive: true, icon })

        const iconSpace = wrapper.get('button .icon')

        expect(iconSpace.find('svg').exists()).toBe(icon !== undefined)
      }
    )
  })
})
