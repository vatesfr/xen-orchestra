import { useRouteQuery } from '@core/composables/route-query.composable.ts'
import type { ColumnSort, ColumnSortDirection, ColumnSortValue } from '@core/packages/table/types.ts'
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

const collator = new Intl.Collator(undefined, { numeric: true })

function compareSortValues(value1: ColumnSortValue, value2: ColumnSortValue) {
  if (typeof value1 === 'number' && typeof value2 === 'number') {
    return value1 - value2
  }

  return collator.compare(String(value1), String(value2))
}

export function useColumnSort<TItem, TSortableId extends string>({
  queryParam,
  sortBy,
  defaultSort,
  isColumnVisible,
}: {
  queryParam: string | undefined
  sortBy: { [K in TSortableId]: (item: TItem) => ColumnSortValue } | undefined
  defaultSort: ColumnSort<TSortableId> | undefined
  isColumnVisible: (columnId: string) => boolean
}) {
  const requestedSort = useRequestedSort(queryParam, defaultSort)

  function isSortable(columnId: string): columnId is TSortableId {
    return sortBy !== undefined && Object.hasOwn(sortBy, columnId) && isColumnVisible(columnId)
  }

  function isApplicable(sort: { columnId: string; direction: string }): sort is ColumnSort<TSortableId> {
    return isSortable(sort.columnId) && (sort.direction === 'asc' || sort.direction === 'desc')
  }

  const activeSort = computed((): ColumnSort<TSortableId> | undefined => {
    const sort = requestedSort.value

    if (sort !== undefined && isApplicable(sort)) {
      return { columnId: sort.columnId, direction: sort.direction }
    }

    if (defaultSort !== undefined && isApplicable(defaultSort)) {
      return defaultSort
    }

    return undefined
  })

  function setSort(columnId: TSortableId, direction: ColumnSortDirection) {
    requestedSort.value = { columnId, direction }
  }

  function sortItems(items: TItem[]): TItem[] {
    const sort = activeSort.value

    if (sort === undefined || sortBy === undefined) {
      return [...items]
    }

    const getSortValue = sortBy[sort.columnId]

    const order = sort.direction === 'asc' ? 1 : -1

    return items
      .map(item => ({ item, sortValue: getSortValue(item) }))
      .sort((entry1, entry2) => order * compareSortValues(entry1.sortValue, entry2.sortValue))
      .map(({ item }) => item)
  }

  return { activeSort, isSortable, setSort, sortItems }
}
