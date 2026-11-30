import VtsRow from '@core/components/table/VtsRow.vue'
import type { VueWrapper } from '@vue/test-utils'

const ROW_MARKS = ['error', 'warning'] as const

// The mark of a `VtsRow`: `'error'`, `'warning'`, `'error warning'`, or `undefined` without one
export function readRowMark(row: VueWrapper<InstanceType<typeof VtsRow>>) {
  return ROW_MARKS.filter(mark => row.props(mark)).join(' ') || undefined
}

// The mark of each `VtsRow` of a table, in order
export function findRowMarks(wrapper: Pick<VueWrapper, 'findAllComponents'>) {
  return wrapper.findAllComponents(VtsRow).map(readRowMark)
}

// Whether each `VtsRow` of a table is highlighted as selected, in order
export function findSelectedRowFlags(wrapper: Pick<VueWrapper, 'findAllComponents'>) {
  return wrapper.findAllComponents(VtsRow).map(row => row.props('selected'))
}
