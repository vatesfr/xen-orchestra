import UiLink from '@core/components/ui/link/UiLink.vue'
import { createGlobalTestConfig } from '@core-test/create-global-test-config.ts'
import { mount } from '@vue/test-utils'

function mountLink({ restricted }: { restricted: boolean }) {
  return mount(UiLink, {
    global: createGlobalTestConfig(),
    props: { size: 'medium', href: 'https://example.com', restricted },
    slots: { default: 'Documentation' },
  })
}

it('links to its target', () => {
  const wrapper = mountLink({ restricted: false })

  expect(wrapper.get('a').attributes('href')).toBe('https://example.com')
  expect(wrapper.attributes('aria-disabled')).toBeUndefined()
})

it('loses its target and is announced as disabled when restricted', () => {
  const wrapper = mountLink({ restricted: true })

  expect(wrapper.find('a').exists()).toBe(false)
  expect(wrapper.attributes('aria-disabled')).toBe('true')
})
