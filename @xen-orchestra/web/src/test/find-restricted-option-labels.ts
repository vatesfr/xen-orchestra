import UiDropdown from '@core/components/ui/dropdown/UiDropdown.vue'
import type { VueWrapper } from '@vue/test-utils'

export function findRestrictedOptionLabels(wrapper: VueWrapper) {
  return wrapper
    .findAllComponents(UiDropdown)
    .filter(option => option.props('restricted'))
    .map(option => option.text())
}
