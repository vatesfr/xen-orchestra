import UiCheckbox from '@core/components/ui/checkbox/UiCheckbox.vue'
import { getComponentByLabel } from '@core-test/get-component-by-label.ts'
import type { VueWrapper } from '@vue/test-utils'

// Found by its label alone: the info a checkbox shows below is not part of it
export function getUiCheckbox(wrapper: Pick<VueWrapper, 'findAllComponents'>, label: string) {
  return getComponentByLabel(wrapper.findAllComponents(UiCheckbox), label, checkbox =>
    checkbox.find('.checkbox-label').text()
  )
}

export function getCheckbox(wrapper: Pick<VueWrapper, 'findAllComponents'>, label: string) {
  return getUiCheckbox(wrapper, label).get<HTMLInputElement>('input')
}
