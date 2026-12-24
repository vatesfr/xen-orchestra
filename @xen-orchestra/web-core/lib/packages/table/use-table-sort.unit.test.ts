import type { ColumnSort, TableColumnVisibility } from '@core/packages/table/types.ts'
import { createTableColumnVisibility } from '@core/packages/table/use-table-column-visibility.ts'
import { useTableSort } from '@core/packages/table/use-table-sort.ts'
import { mountWithSetup, mountWithSetupResult } from '@core-test/mount-with-setup.ts'
import { flushPromises } from '@vue/test-utils'
import { ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

type Vm = { name: string; vcpus: number }

const vms: Vm[] = [
  { name: 'Web', vcpus: 4 },
  { name: 'Database', vcpus: 8 },
  { name: 'Backup', vcpus: 2 },
]

function mountVmSort({
  defaultSort,
  queryParam,
  columnVisibility,
}: {
  defaultSort?: ColumnSort<'name' | 'vcpus'>
  queryParam?: string
  columnVisibility?: TableColumnVisibility
} = {}) {
  const { result } = mountWithSetupResult(() => ({
    result: {
      sort: useTableSort({
        sortBy: {
          name: (vm: Vm) => vm.name,
          vcpus: (vm: Vm) => vm.vcpus,
        },
        defaultSort,
        queryParam,
        columnVisibility,
      }),
      route: useRoute(),
      router: useRouter(),
    },
    render: () => null,
  }))

  return {
    ...result,
    readOrder: (items = vms) => result.sort.sortItems(items).map(vm => vm.name),
  }
}

describe('sortItems', () => {
  it('keeps the order of the items without a sort', () => {
    const { readOrder } = mountVmSort()

    expect(readOrder()).toEqual(['Web', 'Database', 'Backup'])
  })

  it.each([
    { direction: 'asc' as const, expected: ['Backup', 'Web', 'Database'] },
    { direction: 'desc' as const, expected: ['Database', 'Web', 'Backup'] },
  ])('sorts the items in the $direction order of the default sort', ({ direction, expected }) => {
    const { readOrder } = mountVmSort({ defaultSort: { columnId: 'vcpus', direction } })

    expect(readOrder()).toEqual(expected)
  })

  it.each([{ defaultSort: undefined }, { defaultSort: { columnId: 'name', direction: 'asc' } as const }])(
    'returns a copy without changing the items (default sort: $defaultSort)',
    ({ defaultSort }) => {
      const { sort } = mountVmSort({ defaultSort })
      const items = [...vms]

      const sortedItems = sort.sortItems(items)

      expect(sortedItems).not.toBe(items)
      expect(items).toEqual(vms)
    }
  )

  it('sorts strings in their natural order', () => {
    const { readOrder } = mountVmSort({ defaultSort: { columnId: 'name', direction: 'asc' } })

    const items = ['vm-10', 'vm-2', 'vm-1'].map(name => ({ name, vcpus: 1 }))

    expect(readOrder(items)).toEqual(['vm-1', 'vm-2', 'vm-10'])
  })

  it.each([
    { direction: 'asc' as const, expected: ['-Infinity', 'One', 'Infinity', 'Other Infinity', 'NaN'] },
    { direction: 'desc' as const, expected: ['Infinity', 'Other Infinity', 'One', '-Infinity', 'NaN'] },
  ])('sorts NaN after every other number in the $direction order', ({ direction, expected }) => {
    const { readOrder } = mountVmSort({ defaultSort: { columnId: 'vcpus', direction } })

    const items = [
      { name: 'NaN', vcpus: NaN },
      { name: 'Infinity', vcpus: Infinity },
      { name: 'One', vcpus: 1 },
      { name: 'Other Infinity', vcpus: Infinity },
      { name: '-Infinity', vcpus: -Infinity },
    ]

    expect(readOrder(items)).toEqual(expected)
  })

  it.each([
    { direction: 'asc' as const, expected: ['Two', 'Text', 'NaN', 'Undefined', 'Null', 'Empty', 'Blank'] },
    { direction: 'desc' as const, expected: ['Text', 'Two', 'NaN', 'Undefined', 'Null', 'Empty', 'Blank'] },
  ])('sorts missing values last in the $direction order', ({ direction, expected }) => {
    const { readOrder } = mountVmSort({ defaultSort: { columnId: 'vcpus', direction } })

    const items = [
      { name: 'NaN', vcpus: NaN },
      { name: 'Undefined', vcpus: undefined },
      { name: 'Two', vcpus: 2 },
      { name: 'Null', vcpus: null },
      { name: 'Text', vcpus: 'text' },
      { name: 'Empty', vcpus: '' },
      { name: 'Blank', vcpus: '  ' },
    ] as unknown as Vm[]

    expect(readOrder(items)).toEqual(expected)
  })

  it.each([
    { direction: 'asc' as const, expected: ['Backup', 'Database', 'Web'] },
    { direction: 'desc' as const, expected: ['Web', 'Database', 'Backup'] },
  ])('sorts the items in the $direction order set for a column', ({ direction, expected }) => {
    const { sort, readOrder } = mountVmSort()

    sort.setSort('name', direction)

    expect(readOrder()).toEqual(expected)
  })
})

describe('activeSort', () => {
  it('is undefined without a sort', () => {
    const { sort } = mountVmSort()

    expect(sort.activeSort.value).toBeUndefined()
  })

  it('is the sort applied to the items', () => {
    const { sort } = mountVmSort({ defaultSort: { columnId: 'name', direction: 'asc' } })

    expect(sort.activeSort.value).toEqual({ columnId: 'name', direction: 'asc' })

    sort.setSort('vcpus', 'desc')

    expect(sort.activeSort.value).toEqual({ columnId: 'vcpus', direction: 'desc' })
  })
})

describe('defaultSort', () => {
  it('only accepts a column of sortBy', () => {
    mountWithSetup(() => {
      useTableSort({
        sortBy: { name: (vm: Vm) => vm.name },
        // @ts-expect-error `vcpus` isn't in sortBy
        defaultSort: { columnId: 'vcpus', direction: 'asc' },
      })

      return () => null
    })
  })
})

describe('with a columnVisibility', () => {
  const defaultSort = { columnId: 'name', direction: 'asc' } as const

  it.each([
    { case: 'the default sort', defaultSort, expected: ['Backup', 'Database', 'Web'] },
    { case: 'no sort without a default one', defaultSort: undefined, expected: ['Web', 'Database', 'Backup'] },
  ])('goes back to $case while the sorted column is hidden', ({ defaultSort, expected }) => {
    const columnVisibility = createTableColumnVisibility()
    const { sort, readOrder } = mountVmSort({ defaultSort, columnVisibility })
    sort.setSort('vcpus', 'desc')

    columnVisibility.setVisible('vcpus', false)

    expect(sort.activeSort.value).toEqual(defaultSort)
    expect(readOrder()).toEqual(expected)

    columnVisibility.setVisible('vcpus', true)

    expect(sort.activeSort.value).toEqual({ columnId: 'vcpus', direction: 'desc' })
    expect(readOrder()).toEqual(['Database', 'Web', 'Backup'])
  })

  it('sorts by a column saved as hidden that can no longer be hidden', () => {
    const columnVisibility = createTableColumnVisibility(ref(new Set(['vcpus'])))
    columnVisibility.setHideableColumnIds(['name'])
    const { sort } = mountVmSort({ defaultSort, columnVisibility })

    sort.setSort('vcpus', 'desc')

    expect(sort.activeSort.value).toEqual({ columnId: 'vcpus', direction: 'desc' })
  })

  it('keeps the default sort when its own column is hidden', () => {
    const columnVisibility = createTableColumnVisibility()
    const { sort } = mountVmSort({ defaultSort, columnVisibility })

    columnVisibility.setVisible('name', false)

    expect(sort.activeSort.value).toEqual(defaultSort)
  })
})

describe('with a queryParam', () => {
  it('reads the sort from the route query param', async () => {
    const { router, readOrder } = mountVmSort({ queryParam: 'vms.sort' })

    await router.push({ query: { 'vms.sort': 'vcpus,desc' } })

    expect(readOrder()).toEqual(['Database', 'Web', 'Backup'])
  })

  it('stores the sort in the route query param', async () => {
    const { sort, route } = mountVmSort({ queryParam: 'vms.sort' })

    sort.setSort('vcpus', 'desc')
    await flushPromises()

    expect(route.query['vms.sort']).toBe('vcpus,desc')
  })

  it('does not store the default sort in the route query param', async () => {
    const { sort, route } = mountVmSort({
      queryParam: 'vms.sort',
      defaultSort: { columnId: 'vcpus', direction: 'asc' },
    })

    sort.setSort('name', 'asc')
    await flushPromises()
    sort.setSort('vcpus', 'asc')
    await flushPromises()

    expect(route.query['vms.sort']).toBeUndefined()
  })

  it('keeps the same activeSort while another route query param changes', async () => {
    const { router, sort } = mountVmSort({ queryParam: 'vms.sort' })

    await router.push({ query: { 'vms.sort': 'vcpus,desc' } })

    const activeSort = sort.activeSort.value
    const onSortChange = vi.fn()

    watch(sort.activeSort, onSortChange)

    await router.push({ query: { 'vms.sort': 'vcpus,desc', page: '2' } })
    await flushPromises()

    expect(sort.activeSort.value).toBe(activeSort)
    expect(onSortChange).not.toHaveBeenCalled()
  })

  it.each(['description,asc', 'unknown,asc', 'vcpus,up', 'vcpus', '', '__proto__,asc', 'constructor,asc'])(
    'falls back to the default sort on the malformed or unsortable sort %j',
    async query => {
      const { router, readOrder } = mountVmSort({
        queryParam: 'vms.sort',
        defaultSort: { columnId: 'vcpus', direction: 'asc' },
      })

      await router.push({ query: { 'vms.sort': query } })

      expect(readOrder()).toEqual(['Backup', 'Web', 'Database'])
    }
  )
})
