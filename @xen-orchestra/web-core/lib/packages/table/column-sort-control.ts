import type { ColumnSortDirection } from '@core/packages/table/types.ts'
import { type ComputedRef, inject, type InjectionKey, provide } from 'vue'

export type ColumnSortControl = {
  direction: ComputedRef<ColumnSortDirection | undefined>
  sort: (direction: ColumnSortDirection) => void
}

type ProvidedColumnSortControl = ColumnSortControl & { markAsRendered: () => void }

const IK_COLUMN_SORT_CONTROL = Symbol('IK_COLUMN_SORT_CONTROL') as InjectionKey<ProvidedColumnSortControl>

export function provideColumnSortControl(control: ColumnSortControl) {
  let isRendered = false

  provide(IK_COLUMN_SORT_CONTROL, {
    ...control,
    markAsRendered: () => {
      isRendered = true
    },
  })

  return { isRendered: () => isRendered }
}

export function useColumnSortControl(): ColumnSortControl | undefined {
  const control = inject(IK_COLUMN_SORT_CONTROL, undefined)

  control?.markAsRendered()

  return control
}
