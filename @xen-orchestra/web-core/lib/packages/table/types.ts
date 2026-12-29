import type { ComputedRef, MaybeRefOrGetter, Ref, VNode } from 'vue'

export type ColumnRenderer<THeadArgs extends any[], TBodyArgs extends any[]> = {
  label?: MaybeRefOrGetter<string | undefined>
  renderHead: (...args: THeadArgs) => VNode
  renderBody: (...args: TBodyArgs) => VNode
}

export type Columns = Record<string, ColumnRenderer<any, any>>

export type ColumnSortDirection = 'asc' | 'desc'

export type ColumnSort<TColumnId extends string = string> = {
  columnId: TColumnId
  direction: ColumnSortDirection
}

export type ColumnSortValue = string | number | null | undefined

export type TableSort<TSortableId extends string = string> = {
  activeSort: ComputedRef<ColumnSort<TSortableId> | undefined>
  isSortable: (columnId: string) => columnId is TSortableId
  setSort(columnId: TSortableId, direction: ColumnSortDirection): void
}

export type TableItemsSort<TItem, TSortableId extends string = string> = TableSort<TSortableId> & {
  sortItems: (items: TItem[]) => TItem[]
}

export type TableColumnVisibility = {
  hiddenColumnIds: Readonly<Ref<ReadonlySet<string>>>
  setVisible(columnId: string, visible: boolean): void
  setHideableColumnIds(columnIds: MaybeRefOrGetter<string[]>): void
}

export type AreAllPropertiesOptional<T> = Record<string, never> extends T ? true : false
