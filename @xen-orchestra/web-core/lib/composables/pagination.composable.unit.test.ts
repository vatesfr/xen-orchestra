import { usePagination } from '@core/composables/pagination.composable.ts'
import { useTableSort } from '@core/packages/table/use-table-sort.ts'
import { createGlobalTestConfig } from '@core-test/create-global-test-config.ts'
import { mountWithSetupResult } from '@core-test/mount-with-setup.ts'
import { flushPromises } from '@vue/test-utils'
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
