import type { Columns, TableColumnVisibility } from '@core/packages/table/types.ts'
import { computed, type ComputedRef, inject, type InjectionKey, provide, toValue, watch } from 'vue'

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
  columnVisibility: TableColumnVisibility
): ColumnVisibilityControl {
  const labelledColumns = computed(() =>
    Object.entries(columns).flatMap(([id, column]) => {
      const label = toValue(column.label)

      return label ? [{ id, label }] : []
    })
  )

  const lockedColumnId = computed(() => labelledColumns.value[0]?.id)

  const hideableColumns = computed(() =>
    labelledColumns.value
      .filter(({ id }) => id !== lockedColumnId.value)
      .map(({ id, label }) => ({ id, label, visible: !columnVisibility.hiddenColumnIds.value.has(id) }))
  )

  watch(
    () => {
      const columnId = lockedColumnId.value

      return columnId !== undefined && columnVisibility.hiddenColumnIds.value.has(columnId) ? columnId : undefined
    },
    hiddenLockedColumnId => {
      if (hiddenLockedColumnId !== undefined) {
        columnVisibility.setVisible(hiddenLockedColumnId, true)
      }
    },
    { immediate: true, flush: 'sync' }
  )

  function setAllVisible(visible: boolean) {
    hideableColumns.value.forEach(column => columnVisibility.setVisible(column.id, visible))
  }

  return {
    columns: hideableColumns,
    toggle: (columnId, visible) => {
      if (hideableColumns.value.some(column => column.id === columnId)) {
        columnVisibility.setVisible(columnId, visible)
      }
    },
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
