import { useRouteQuery } from '@core/composables/route-query.composable.ts'
import type {
  ColumnSort,
  ColumnSortDirection,
  ColumnSortValue,
  TableColumnVisibility,
  TableItemsSort,
} from '@core/packages/table/types.ts'
import { compareStrings } from '@core/utils/compare-strings.util.ts'
import { computed, type Ref, ref } from 'vue'

type RequestedColumnSort = { columnId: string; direction: string }

function toQuery(sort: RequestedColumnSort) {
  return `${sort.columnId},${sort.direction}`
}

function toRequestedSort(query: string): RequestedColumnSort {
  const [columnId = '', direction = ''] = query.split(',')

  return { columnId, direction }
}

function useRequestedSort(
  queryParam: string | undefined,
  defaultSort: RequestedColumnSort | undefined
): Ref<RequestedColumnSort | undefined> {
  if (queryParam === undefined) {
    return ref(defaultSort)
  }

  return useRouteQuery(queryParam, {
    defaultQuery: defaultSort === undefined ? '' : toQuery(defaultSort),
    toData: toRequestedSort,
    toQuery,
  })
}

function isMissingSortValue(value: ColumnSortValue) {
  return (
    value === undefined || value === null || Number.isNaN(value) || (typeof value === 'string' && value.trim() === '')
  )
}

function compareSortValues(value1: ColumnSortValue, value2: ColumnSortValue, order: 1 | -1) {
  if (isMissingSortValue(value1)) {
    return isMissingSortValue(value2) ? 0 : 1
  }

  if (isMissingSortValue(value2)) {
    return -1
  }

  if (typeof value1 === 'number' && typeof value2 === 'number') {
    return order * (value1 < value2 ? -1 : value1 > value2 ? 1 : 0)
  }

  return order * compareStrings(String(value1), String(value2))
}

function isSameSort(sort1: RequestedColumnSort | undefined, sort2: RequestedColumnSort | undefined) {
  return sort1?.columnId === sort2?.columnId && sort1?.direction === sort2?.direction
}

export function useTableSort<TItem, TSortableId extends string>({
  sortBy,
  defaultSort,
  queryParam,
  columnVisibility,
}: {
  sortBy: { [K in TSortableId]: (item: TItem) => ColumnSortValue }
  defaultSort?: ColumnSort<NoInfer<TSortableId>>
  queryParam?: string
  columnVisibility?: TableColumnVisibility
}): TableItemsSort<TItem, TSortableId> {
  const requestedSort = useRequestedSort(queryParam, defaultSort)

  function isSortable(columnId: string): columnId is TSortableId {
    return Object.hasOwn(sortBy, columnId)
  }

  function isApplicable(sort: RequestedColumnSort): sort is ColumnSort<TSortableId> {
    return isSortable(sort.columnId) && (sort.direction === 'asc' || sort.direction === 'desc')
  }

  function isHidden(columnId: string) {
    return columnVisibility !== undefined && columnVisibility.hiddenColumnIds.value.has(columnId)
  }

  function getApplicableSort(): ColumnSort<TSortableId> | undefined {
    const sort = requestedSort.value

    if (sort !== undefined && isApplicable(sort) && !isHidden(sort.columnId)) {
      return { columnId: sort.columnId, direction: sort.direction }
    }

    if (defaultSort !== undefined && isApplicable(defaultSort)) {
      return defaultSort
    }

    return undefined
  }

  const activeSort = computed<ColumnSort<TSortableId> | undefined>(previousSort => {
    const sort = getApplicableSort()

    return isSameSort(sort, previousSort) ? previousSort : sort
  })

  function setSort(columnId: TSortableId, direction: ColumnSortDirection) {
    requestedSort.value = { columnId, direction }
  }

  function sortItems(items: TItem[]): TItem[] {
    const sort = activeSort.value

    if (sort === undefined) {
      return [...items]
    }

    const getSortValue = sortBy[sort.columnId]

    const order = sort.direction === 'asc' ? 1 : -1

    return items
      .map(item => ({ item, sortValue: getSortValue(item) }))
      .sort((entry1, entry2) => compareSortValues(entry1.sortValue, entry2.sortValue, order))
      .map(({ item }) => item)
  }

  return {
    activeSort,
    isSortable,
    setSort,
    sortItems,
  }
}
