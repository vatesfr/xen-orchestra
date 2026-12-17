import UiButtonIcon from '@core/components/ui/button-icon/UiButtonIcon.vue'
import { createGlobalTestConfig } from '@core-test/create-global-test-config.ts'
import { mount } from '@vue/test-utils'

function mountButtonIcon({ restricted = false }: { restricted?: boolean } = {}) {
  const onClick = vi.fn()

  const wrapper = mount(UiButtonIcon, {
    global: createGlobalTestConfig(),
    props: { icon: 'fa:trash', accent: 'brand', size: 'medium', restricted },
    attrs: { onClick },
  })

  return { wrapper, onClick }
}

it('is marked as disabled but stays focusable when restricted', () => {
  const { wrapper } = mountButtonIcon({ restricted: true })

  expect(wrapper.attributes('aria-disabled')).toBe('true')
  expect(wrapper.attributes('disabled')).toBeUndefined()
})

it('is not marked as disabled by default', () => {
  const { wrapper } = mountButtonIcon()

  expect(wrapper.attributes('aria-disabled')).toBeUndefined()
})

it('has the muted variant when restricted', () => {
  const restrictedButtonIcon = mountButtonIcon({ restricted: true })
  const buttonIcon = mountButtonIcon()

  expect(restrictedButtonIcon.wrapper.classes()).toContain('muted')
  expect(buttonIcon.wrapper.classes()).not.toContain('muted')
})

it('runs its click listener only when not restricted', async () => {
  const restrictedButtonIcon = mountButtonIcon({ restricted: true })
  const buttonIcon = mountButtonIcon()

  await restrictedButtonIcon.wrapper.trigger('click')
  await buttonIcon.wrapper.trigger('click')

  expect(restrictedButtonIcon.onClick).not.toHaveBeenCalled()
  expect(buttonIcon.onClick).toHaveBeenCalledTimes(1)
})
