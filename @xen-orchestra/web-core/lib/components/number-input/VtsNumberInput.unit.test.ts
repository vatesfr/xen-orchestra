import VtsNumberInput from '@core/components/number-input/VtsNumberInput.vue'
import { createGlobalTestConfig } from '@core-test/create-global-test-config.ts'
import { blurField, setFieldValue } from '@core-test/field-events.ts'
import { mount } from '@vue/test-utils'

function mountNumberInput() {
  return mount(VtsNumberInput, {
    global: createGlobalTestConfig(),
    props: { label: 'Quantity' },
  })
}

describe('VtsNumberInput', () => {
  it('updates the model with a number', async () => {
    expect(await setFieldValue(mountNumberInput(), 'input', '12')).toEqual([[12]])
  })

  it('emits blur when the focus leaves the input', async () => {
    expect(await blurField(mountNumberInput(), 'input')).toHaveLength(1)
  })
})
