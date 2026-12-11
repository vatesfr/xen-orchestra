import UiRadioButton from '@core/components/ui/radio-button/UiRadioButton.vue'
import { getComponentByLabel } from '@core-test/get-component-by-label.ts'
import { flushPromises, type VueWrapper } from '@vue/test-utils'

export function getRadioButton(wrapper: Pick<VueWrapper, 'findAllComponents'>, label: string) {
  return getComponentByLabel(wrapper.findAllComponents(UiRadioButton), label)
}

export async function checkRadioButton(wrapper: Pick<VueWrapper, 'findAllComponents'>, label: string) {
  await getRadioButton(wrapper, label).get('input').setValue()
  await flushPromises()
}
