import UiButton from '@core/components/ui/button/UiButton.vue'
import { createGlobalTestConfig } from '@core-test/create-global-test-config.ts'
import { mount } from '@vue/test-utils'

function mountButton({ restricted = false }: { restricted?: boolean } = {}) {
  const onClick = vi.fn()

  const wrapper = mount(UiButton, {
    global: createGlobalTestConfig(),
    props: { variant: 'primary', accent: 'brand', size: 'medium', restricted },
    attrs: { onClick },
    slots: { default: 'Label' },
  })

  return { wrapper, onClick }
}

it('is marked as disabled but stays focusable when restricted', () => {
  const { wrapper } = mountButton({ restricted: true })

  expect(wrapper.attributes('aria-disabled')).toBe('true')
  expect(wrapper.attributes('disabled')).toBeUndefined()
})

it('is not marked as disabled by default', () => {
  const { wrapper } = mountButton()

  expect(wrapper.attributes('aria-disabled')).toBeUndefined()
})

it('has the disabled variant when restricted', () => {
  const restrictedButton = mountButton({ restricted: true })
  const button = mountButton()

  expect(restrictedButton.wrapper.classes()).toContain('disabled')
  expect(button.wrapper.classes()).not.toContain('disabled')
})

it('runs its click listener only when not restricted', async () => {
  const restrictedButton = mountButton({ restricted: true })
  const button = mountButton()

  await restrictedButton.wrapper.trigger('click')
  await button.wrapper.trigger('click')

  expect(restrictedButton.onClick).not.toHaveBeenCalled()
  expect(button.onClick).toHaveBeenCalledTimes(1)
})
