import UiRadioButton from '@core/components/ui/radio-button/UiRadioButton.vue'
import { createGlobalTestConfig } from '@core-test/create-global-test-config.ts'
import { findAccentedInfos } from '@core-test/find-accented-labels.ts'
import { mount } from '@vue/test-utils'

type RadioButtonProps = {
  disabledReason?: string
}

type RadioButtonSlots = {
  disabledReason?: string
}

function mountRadioButton(props: RadioButtonProps = {}, slots: RadioButtonSlots = {}) {
  return mount(UiRadioButton, {
    global: createGlobalTestConfig(),
    props: { accent: 'brand', value: 'file', ...props },
    slots: { default: 'File', ...slots },
  })
}

describe('disabledReason', () => {
  it('shows no reason by default', () => {
    expect(findAccentedInfos(mountRadioButton())).toEqual([])
  })

  it('shows the reason as a locked message', () => {
    const wrapper = mountRadioButton({ disabledReason: 'Permission required' })

    expect(findAccentedInfos(wrapper)).toEqual([{ label: 'Permission required', accent: 'locked' }])
  })

  it('shows the slot in place of the prop', () => {
    const wrapper = mountRadioButton({ disabledReason: 'Permission required' }, { disabledReason: 'Import running' })

    expect(findAccentedInfos(wrapper)).toEqual([{ label: 'Import running', accent: 'locked' }])
  })

  it('keeps the reason out of the label', () => {
    const wrapper = mountRadioButton({ disabledReason: 'Permission required' })

    expect(wrapper.get('label').text()).toBe('File')
  })
})
