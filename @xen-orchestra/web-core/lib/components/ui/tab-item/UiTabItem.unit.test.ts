import UiTabItem from '@core/components/ui/tab-item/UiTabItem.vue'
import { createGlobalTestConfig } from '@core-test/create-global-test-config.ts'
import { mount } from '@vue/test-utils'

function mountTabItem({ restricted }: { restricted: boolean }) {
  return mount(UiTabItem, {
    global: createGlobalTestConfig(),
    props: { tag: 'a', href: '/vm/vm-42/console', restricted },
    slots: { default: 'Console' },
  })
}

it('links to its page', () => {
  const wrapper = mountTabItem({ restricted: false })

  expect(wrapper.element.tagName).toBe('A')
  expect(wrapper.attributes('href')).toBe('/vm/vm-42/console')
  expect(wrapper.attributes('aria-disabled')).toBeUndefined()
})

it('loses its link and is announced as disabled when restricted', () => {
  const wrapper = mountTabItem({ restricted: true })

  expect(wrapper.element.tagName).toBe('SPAN')
  expect(wrapper.attributes('href')).toBeUndefined()
  expect(wrapper.attributes('aria-disabled')).toBe('true')
})
