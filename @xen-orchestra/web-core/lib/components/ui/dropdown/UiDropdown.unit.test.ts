import UiDropdown from '@core/components/ui/dropdown/UiDropdown.vue'
import { createGlobalTestConfig } from '@core-test/create-global-test-config.ts'
import { mount } from '@vue/test-utils'

function mountDropdown({ restricted = false }: { restricted?: boolean } = {}) {
  return mount(UiDropdown, {
    global: createGlobalTestConfig(),
    props: { accent: 'normal', restricted },
    slots: { default: 'Label' },
  })
}

it('is marked as disabled when restricted', () => {
  expect(mountDropdown({ restricted: true }).attributes('aria-disabled')).toBe('true')
})

it('is not marked as disabled by default', () => {
  expect(mountDropdown().attributes('aria-disabled')).toBeUndefined()
})

it('has the disabled variant when restricted', () => {
  expect(mountDropdown({ restricted: true }).classes()).toContain('disabled')
  expect(mountDropdown().classes()).not.toContain('disabled')
})
