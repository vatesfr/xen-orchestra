import { useRouteQuery } from '@core/composables/route-query.composable.ts'
import type { TableItemsSort } from '@core/packages/table'
import { keepIfEqual } from '@core/utils/keep-if-equal.util.ts'
import { toComputed } from '@core/utils/to-computed.util.ts'
import { clamp, useLocalStorage } from '@vueuse/core'
import { computed, type MaybeRefOrGetter, ref, toValue, watch } from 'vue'

export type PaginationBindings = {
  showBy: number
  'onUpdate:showBy': (value: number) => void
  from: number
  to: number
  total: number
  isFirstPage: boolean
  isLastPage: boolean
  onFirst: () => void
  onLast: () => void
  onNext: () => void
  onPrevious: () => void
}

export function usePagination<T>(
  id: string,
  _records: MaybeRefOrGetter<T[]>,
  options?: {
    ignoreRoute?: boolean
    sort?: Pick<TableItemsSort<T>, 'sortItems' | 'activeSort'>
  }
) {
  const sort = options?.sort

  const records = sort === undefined ? toComputed(_records) : computed(() => sort.sortItems(toValue(_records)))

  const showBy = useLocalStorage(`${id}.per-page`, 24)

  const pageSize = computed({
    get: () => (showBy.value === -1 ? Number.MAX_SAFE_INTEGER : showBy.value),
    set: value => (showBy.value = value),
  })

  function toStartIndex(rawIndex: number | string) {
    const index = clamp(+rawIndex, 0, records.value.length - 1) || 0

    return Math.floor(index / pageSize.value) * pageSize.value
  }

  function useLocalStartIndex() {
    const localStartIndex = ref(0)

    return computed({
      get: () => toStartIndex(localStartIndex.value),
      set: value => (localStartIndex.value = toStartIndex(value)),
    })
  }

  const startIndex = options?.ignoreRoute
    ? useLocalStartIndex()
    : useRouteQuery<number>(`${id}.idx`, {
        defaultQuery: '0',
        toData: value => toStartIndex(value),
        toQuery: value => toStartIndex(value).toString(10),
      })

  const endIndex = computed(() => Math.min(startIndex.value + pageSize.value - 1, records.value.length - 1))

  const isFirstPage = computed(() => startIndex.value <= 0)

  const isLastPage = computed(() => endIndex.value >= records.value.length - 1)

  const pageRecords = computed<T[]>(previousPageRecords =>
    keepIfEqual(previousPageRecords, records.value.slice(startIndex.value, endIndex.value + 1))
  )

  function seek(predicate: (record: T) => boolean) {
    const index = records.value.findIndex(predicate)

    if (index !== -1) {
      startIndex.value = index
    }
  }

  function goToNextPage() {
    if (!isLastPage.value) {
      startIndex.value = startIndex.value + pageSize.value
    }
  }

  function goToPreviousPage() {
    if (!isFirstPage.value) {
      startIndex.value = startIndex.value - pageSize.value
    }
  }

  function goToFirstPage() {
    startIndex.value = 0
  }

  function goToLastPage() {
    startIndex.value = records.value.length - 1
  }

  if (sort !== undefined) {
    watch(sort.activeSort, () => goToFirstPage())
  }

  const paginationBindings = computed<PaginationBindings>(() => ({
    showBy: showBy.value,
    'onUpdate:showBy': (value: number) => (showBy.value = value),
    from: Math.max(0, startIndex.value + 1),
    to: endIndex.value + 1,
    total: records.value.length,
    isFirstPage: isFirstPage.value,
    isLastPage: isLastPage.value,
    onFirst: goToFirstPage,
    onLast: goToLastPage,
    onNext: goToNextPage,
    onPrevious: goToPreviousPage,
  }))

  return {
    startIndex,
    endIndex,
    seek,
    showBy,
    isFirstPage,
    isLastPage,
    goToPreviousPage,
    goToNextPage,
    goToFirstPage,
    goToLastPage,
    pageRecords,
    paginationBindings,
  }
}
