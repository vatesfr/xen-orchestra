import UiRadioButton from '@core/components/ui/radio-button/UiRadioButton.vue'
import { getComponentByLabel } from '@core-test/get-component-by-label.ts'
import { flushPromises, type VueWrapper } from '@vue/test-utils'

// Found by its label alone: the reason a radio button shows below is not part of it
export function getRadioButton(wrapper: Pick<VueWrapper, 'findAllComponents'>, label: string) {
  return getComponentByLabel(wrapper.findAllComponents(UiRadioButton), label, radioButton =>
    radioButton.find('.radio-label').text()
  )
}

export async function checkRadioButton(wrapper: Pick<VueWrapper, 'findAllComponents'>, label: string) {
  await getRadioButton(wrapper, label).get('input').setValue()
  await flushPromises()
}
