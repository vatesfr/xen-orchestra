import VtsKeyFigure from '@core/components/key-figure/VtsKeyFigure.vue'
import { createGlobalTestConfig } from '@core-test/create-global-test-config.ts'
import { mount } from '@vue/test-utils'

function mountKeyFigure({
  props = {},
  slots = {},
}: {
  props?: Partial<InstanceType<typeof VtsKeyFigure>['$props']>
  slots?: Record<string, string>
} = {}) {
  return mount(VtsKeyFigure, {
    global: createGlobalTestConfig(),
    props: { label: 'Storage', value: '141', accent: 'neutral', size: 'medium', ...props },
    slots,
  })
}

it('renders the label and the value', () => {
  const wrapper = mountKeyFigure()

  expect(wrapper.get('.label').text()).toBe('Storage')
  expect(wrapper.get('.value').text()).toBe('141')
})

it('renders the value as given, without formatting it', () => {
  const wrapper = mountKeyFigure({ props: { value: '€11.73' } })

  expect(wrapper.get('.value').text()).toBe('€11.73')
})

it('renders the unit and the reference only when given', () => {
  const bare = mountKeyFigure()
  const full = mountKeyFigure({ props: { unit: 'GiB', reference: 400 } })

  expect(bare.find('.unit').exists()).toBe(false)
  expect(bare.find('.reference').exists()).toBe(false)
  expect(full.get('.unit').text()).toBe('GiB')
  expect(full.get('.reference').text()).toBe('400')
})

it('renders the footnote and icon slots only when used', () => {
  const bare = mountKeyFigure()
  const withSlots = mountKeyFigure({ slots: { footnote: '1 snapshot kept', icon: '<i class="test-icon" />' } })

  expect(bare.find('.footnote').exists()).toBe(false)
  expect(bare.find('.icon').exists()).toBe(false)
  expect(withSlots.get('.footnote').text()).toBe('1 snapshot kept')
  expect(withSlots.get('.icon').find('.test-icon').exists()).toBe(true)
})

it('applies the accent and size variants', () => {
  const wrapper = mountKeyFigure({ props: { accent: 'warning', size: 'large' } })

  expect(wrapper.classes()).toContain('accent--warning')
  expect(wrapper.classes()).toContain('size--large')
  expect(wrapper.get('.value').classes()).toContain('typo-h2')
})
