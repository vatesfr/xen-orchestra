import FormRichCheckbox from '@/shared/components/form/FormRichCheckbox.vue'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import UiRichCheckbox from '@core/components/ui/rich-checkbox/UiRichCheckbox.vue'
import { setFieldValue } from '@core-test/field-events.ts'
import { readForwardedFlag } from '@core-test/read-forwarded-flag.ts'
import { mount } from '@vue/test-utils'

type RichCheckboxProps = InstanceType<typeof FormRichCheckbox>['$props']

function mountRichCheckbox(props: Partial<RichCheckboxProps> = {}, attrs: Record<string, unknown> = {}) {
  return mount(FormRichCheckbox, {
    props: { modelValue: false, ...props },
    attrs,
    slots: { default: 'Take a snapshot' },
    global: createGlobalTestConfig(),
  })
}

it('renders its default slot as its label', () => {
  expect(mountRichCheckbox().get('.ui-rich-checkbox .label').text()).toBe('Take a snapshot')
})

it('reflects its value', () => {
  expect(mountRichCheckbox({ modelValue: true }).getComponent(UiRichCheckbox).props('modelValue')).toBe(true)
  expect(mountRichCheckbox({ modelValue: false }).getComponent(UiRichCheckbox).props('modelValue')).toBe(false)
})

it('emits the new value when toggled', async () => {
  expect(await setFieldValue(mountRichCheckbox(), 'input', true)).toEqual([[true]])
})

it('forwards its description, disabled reason and tag', () => {
  const checkbox = mountRichCheckbox({
    description: 'Lets you go back',
    disabledReason: 'The XOA VM is unknown',
    tag: 'Recommended',
  }).getComponent(UiRichCheckbox)

  expect(checkbox.props()).toMatchObject({
    description: 'Lets you go back',
    disabledReason: 'The XOA VM is unknown',
    tag: 'Recommended',
  })
})

it('ignores the validation bindings it receives with its field bindings', () => {
  const wrapper = mountRichCheckbox({}, { error: 'Required', onBlur: () => {} })

  expect(wrapper.attributes()).not.toHaveProperty('error')
})

it('disables its checkbox when it is disabled', () => {
  expect(readForwardedFlag(mountRichCheckbox, UiRichCheckbox, 'disabled')).toEqual([true, false])
})
