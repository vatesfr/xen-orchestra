import { usePagination } from '@core/composables/pagination.composable.ts'
import { useTableSort } from '@core/packages/table/use-table-sort.ts'
import { createGlobalTestConfig } from '@core-test/create-global-test-config.ts'
import { mountWithSetupResult } from '@core-test/mount-with-setup.ts'
import { flushPromises } from '@vue/test-utils'
import { type Ref, shallowRef } from 'vue'
import type { Router } from 'vue-router'

const numbers = [3, 5, 1, 4, 2]

function mountSortedPagination() {
  const { result } = mountWithSetupResult(() => {
    const sort = useTableSort({ sortBy: { value: (number: number) => number } })

    const pagination = usePagination('numbers', numbers, { sort, ignoreRoute: true })

    pagination.showBy.value = 2

    return { result: { sort, pagination }, render: () => null }
  })

  return result
}

describe('usePagination with a sort', () => {
  it('paginates the records in their order without a sort', () => {
    const { pagination } = mountSortedPagination()

    expect(pagination.pageRecords.value).toEqual([3, 5])
  })

  it('paginates the sorted records', () => {
    const { sort, pagination } = mountSortedPagination()

    sort.setSort('value', 'asc')

    expect(pagination.pageRecords.value).toEqual([1, 2])
  })

  it('goes back to the first page when the sort changes', async () => {
    const { sort, pagination } = mountSortedPagination()

    pagination.goToNextPage()

    expect(pagination.pageRecords.value).toEqual([1, 4])

    sort.setSort('value', 'desc')
    await flushPromises()

    expect(pagination.pageRecords.value).toEqual([5, 4])
  })

  it('keeps the page of the route with the sort of the route', async () => {
    const global = createGlobalTestConfig()
    const router = global.plugins.find((plugin): plugin is Router => 'push' in plugin)!

    await router.push({ query: { 'numbers.sort': 'value,desc', 'numbers.idx': '2' } })

    const { result } = mountWithSetupResult(
      () => {
        const sort = useTableSort({ sortBy: { value: (number: number) => number }, queryParam: 'numbers.sort' })

        const pagination = usePagination('numbers', numbers, { sort })

        pagination.showBy.value = 2

        return { result: { pagination }, render: () => null }
      },
      { global }
    )

    await flushPromises()

    expect(result.pagination.pageRecords.value).toEqual([3, 2])
  })
})

describe('usePagination page size', () => {
  const records = Array.from({ length: 250 }, (_, index) => index)

  function mountPagination() {
    const { result } = mountWithSetupResult(() => {
      const pagination = usePagination('records', records, { ignoreRoute: true })

      return { result: pagination, render: () => null }
    })

    return result
  }

  beforeEach(() => {
    localStorage.clear()
  })

  it('shows every record on a single page when the stored page size is "all"', () => {
    localStorage.setItem('records.per-page', '-1')

    const pagination = mountPagination()

    expect(pagination.pageRecords.value).toHaveLength(250)
    expect(pagination.isLastPage.value).toBe(true)
  })

  it('keeps the stored page size', () => {
    localStorage.setItem('records.per-page', '48')

    const pagination = mountPagination()

    expect(pagination.showBy.value).toBe(48)
    expect(pagination.pageRecords.value).toHaveLength(48)
  })
})

describe('usePagination page records', () => {
  type Item = { id: number; name: string }

  function mountPaginationOf(items: Ref<Item[]>) {
    const { result } = mountWithSetupResult(() => {
      const pagination = usePagination('items', items, { ignoreRoute: true })

      pagination.showBy.value = 2

      return { result: pagination, render: () => null }
    })

    return result
  }

  beforeEach(() => {
    localStorage.clear()
  })

  it('keeps the same page when the records change elsewhere than on it, so that the rows are not redrawn', () => {
    const [first, second, third] = [
      { id: 1, name: 'first' },
      { id: 2, name: 'second' },
      { id: 3, name: 'third' },
    ]
    const items = shallowRef([first, second, third])
    const pagination = mountPaginationOf(items)

    const page = pagination.pageRecords.value

    items.value = [first, second, { id: 3, name: 'renamed' }]

    expect(pagination.pageRecords.value).toBe(page)
  })

  it('gives a new page when one of its records changes', () => {
    const [first, second] = [
      { id: 1, name: 'first' },
      { id: 2, name: 'second' },
    ]
    const items = shallowRef([first, second])
    const pagination = mountPaginationOf(items)

    const page = pagination.pageRecords.value
    const updatedSecond = { id: 2, name: 'renamed' }

    items.value = [first, updatedSecond]

    expect(pagination.pageRecords.value).not.toBe(page)
    expect(pagination.pageRecords.value).toEqual([first, updatedSecond])
    expect(pagination.pageRecords.value[1]).toBe(updatedSecond)
  })
})
