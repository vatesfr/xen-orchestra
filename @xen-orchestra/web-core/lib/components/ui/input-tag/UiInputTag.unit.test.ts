import VtsIcon from '@core/components/icon/VtsIcon.vue'
import VtsInputWrapper from '@core/components/input-wrapper/VtsInputWrapper.vue'
import type { InputAccent } from '@core/components/ui/input/UiInput.vue'
import UiInputTag from '@core/components/ui/input-tag/UiInputTag.vue'
import UiLabel from '@core/components/ui/label/UiLabel.vue'
import { createGlobalTestConfig } from '@core-test/create-global-test-config.ts'
import { mount } from '@vue/test-utils'
import { h } from 'vue'

function mountInputTag(accent: InputAccent, disabled = false) {
  return mount(UiInputTag, { props: { accent, disabled }, global: createGlobalTestConfig() })
}

function findIconNames(accent: InputAccent) {
  return mountInputTag(accent)
    .findAllComponents(VtsIcon)
    .map(icon => icon.props('name'))
}

describe('UiInputTag', () => {
  it.each(['neutral', 'success', 'warning', 'danger'] as const)('applies the %s accent', accent => {
    expect(mountInputTag(accent).classes()).toContain(`accent--${accent}`)
  })

  it('is enabled by default', () => {
    const inputTag = mountInputTag('neutral')

    expect(inputTag.attributes('disabled')).toBeUndefined()
    expect(inputTag.classes()).not.toContain('disabled')
  })

  it('is disabled when asked to', () => {
    const inputTag = mountInputTag('neutral', true)

    expect(inputTag.attributes('disabled')).toBeDefined()
    expect(inputTag.classes()).toContain('disabled')
  })

  it('is named by the label of its input wrapper', () => {
    const wrapper = mount(VtsInputWrapper, {
      props: { label: 'Tags' },
      slots: { default: () => h(UiInputTag, { accent: 'neutral' }) },
      global: createGlobalTestConfig(),
    })

    const fieldId = wrapper.getComponent(UiLabel).props('for')

    expect(wrapper.get(`#${fieldId}`).element).toBe(wrapper.getComponent(UiInputTag).element)
  })

  it('shows the success icon before the tags icon with the success accent', () => {
    expect(findIconNames('success')).toEqual(['status:success-circle', 'fa:tags'])
  })

  it.each(['neutral', 'warning', 'danger'] as const)('shows only the tags icon with the %s accent', accent => {
    expect(findIconNames(accent)).toEqual(['fa:tags'])
  })
})
