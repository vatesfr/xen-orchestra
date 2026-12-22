import type { Columns, TableColumnVisibility } from '@core/packages/table/types.ts'
import { computed, type ComputedRef, inject, type InjectionKey, provide, toValue } from 'vue'

export type ColumnVisibility = {
  id: string
  label: string
  visible: boolean
}

export type ColumnVisibilityControl = {
  columns: ComputedRef<ColumnVisibility[]>
  toggle: (columnId: string, visible: boolean) => void
  showAll: () => void
  hideAll: () => void
}

const IK_COLUMN_VISIBILITY_CONTROL = Symbol('IK_COLUMN_VISIBILITY_CONTROL') as InjectionKey<ColumnVisibilityControl>

export function createColumnVisibilityControl(
  columns: Columns,
  columnVisibility: TableColumnVisibility,
  alwaysVisibleIds: string[] = []
): ColumnVisibilityControl {
  const labelledColumns = computed(() =>
    Object.entries(columns).flatMap(([id, column]) => {
      const label = toValue(column.label)

      return label ? [{ id, label }] : []
    })
  )

  const hideableColumns = computed(() =>
    labelledColumns.value.slice(1).filter(({ id }) => !alwaysVisibleIds.includes(id))
  )

  columnVisibility.setHideableColumnIds(() => hideableColumns.value.map(column => column.id))

  function setAllVisible(visible: boolean) {
    hideableColumns.value.forEach(column => columnVisibility.setVisible(column.id, visible))
  }

  return {
    columns: computed(() =>
      hideableColumns.value.map(({ id, label }) => ({
        id,
        label,
        visible: !columnVisibility.hiddenColumnIds.value.has(id),
      }))
    ),
    toggle: (columnId, visible) => columnVisibility.setVisible(columnId, visible),
    showAll: () => setAllVisible(true),
    hideAll: () => setAllVisible(false),
  }
}

export function provideColumnVisibilityControl(control: ColumnVisibilityControl) {
  provide(IK_COLUMN_VISIBILITY_CONTROL, control)
}

export function useColumnVisibilityControl(): ColumnVisibilityControl | undefined {
  return inject(IK_COLUMN_VISIBILITY_CONTROL, undefined)
}
