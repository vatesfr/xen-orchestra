import { getComponentByLabel } from '@core-test/get-component-by-label.ts'
import type { VueWrapper } from '@vue/test-utils'

export function getPropertyCheckbox(wrapper: Pick<VueWrapper, 'findAll'>, label: string) {
  return getComponentByLabel(wrapper.findAll('.item'), label, item => item.get('.label').text()).get('input')
}
