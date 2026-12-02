import VtsRow from '@core/components/table/VtsRow.vue'
import type { VueWrapper } from '@vue/test-utils'

// Whether each `VtsRow` of a table is highlighted as selected, in order
export function findSelectedRowFlags(wrapper: Pick<VueWrapper, 'findAllComponents'>) {
  return wrapper.findAllComponents(VtsRow).map(row => row.props('selected'))
}
