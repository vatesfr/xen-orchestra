import { type ComputedRef, inject, type InjectionKey, provide } from 'vue'

export type ColumnVisibility = {
  id: string
  label: string
  visible: boolean
  disabled: boolean
}

export type ColumnVisibilityControl = {
  columns: ComputedRef<ColumnVisibility[]>
  toggle: (columnId: string, visible: boolean) => void
  showAll: () => void
  hideAll: () => void
}

const IK_COLUMN_VISIBILITY_CONTROL = Symbol('IK_COLUMN_VISIBILITY_CONTROL') as InjectionKey<ColumnVisibilityControl>

export function provideColumnVisibilityControl(control: ColumnVisibilityControl) {
  provide(IK_COLUMN_VISIBILITY_CONTROL, control)
}

export function useColumnVisibilityControl(): ColumnVisibilityControl | undefined {
  return inject(IK_COLUMN_VISIBILITY_CONTROL, undefined)
}
