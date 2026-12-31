import type { ColumnSortDirection } from '@core/packages/table/types.ts'
import { type ComputedRef, inject, type InjectionKey, provide } from 'vue'

export type ColumnSortControl = {
  direction: ComputedRef<ColumnSortDirection | undefined>
  sort: (direction: ColumnSortDirection) => void
}

const IK_COLUMN_SORT_CONTROL = Symbol('IK_COLUMN_SORT_CONTROL') as InjectionKey<ColumnSortControl>

export function provideColumnSortControl(control: ColumnSortControl) {
  provide(IK_COLUMN_SORT_CONTROL, control)
}

export function useColumnSortControl(): ColumnSortControl | undefined {
  return inject(IK_COLUMN_SORT_CONTROL, undefined)
}
