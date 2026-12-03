import MenuItem from '@core/components/menu/MenuItem.vue'
import UiColumnHeader from '@core/components/ui/column-header/UiColumnHeader.vue'
import { type ColumnSortControl, useColumnSortControl } from '@core/packages/table/column-sort-control.ts'
import { defineColumns } from '@core/packages/table/define-columns.ts'
import type { ColumnSort } from '@core/packages/table/types.ts'
import { useNumberColumn } from '@core/tables/column-definitions/number-column.ts'
import { useTextColumn } from '@core/tables/column-definitions/text-column.ts'
import { mountWithSetupResult } from '@core-test/mount-with-setup.ts'
import { flushPromises, type VueWrapper } from '@vue/test-utils'
import { defineComponent, h, type PropType } from 'vue'
import { useRoute, useRouter } from 'vue-router'

type Vm = { name: string; description: string; vcpus: number }

type VmColumnId = keyof Vm

const vms: Vm[] = [
  { name: 'Web', description: 'Nginx front', vcpus: 4 },
  { name: 'Database', description: 'PostgreSQL primary', vcpus: 8 },
  { name: 'Backup', description: 'XO proxy', vcpus: 2 },
]

const useVmColumns = defineColumns(() => ({
  name: useTextColumn({ headerLabel: 'Name' }),
  description: useTextColumn({ headerLabel: 'Description' }),
  vcpus: useNumberColumn({ headerLabel: 'vCPUs' }),
}))

/**
 * Head of a column storing the sort control it receives in `controls`, to drive the sort without a sort menu
 */
function defineSortControlHead(controls: Partial<Record<VmColumnId, ColumnSortControl>>) {
  return defineComponent({
    props: {
      columnId: {
        type: String as PropType<VmColumnId>,
        required: true,
      },
    },
    setup(props) {
      controls[props.columnId] = useColumnSortControl()

      return () => h('th', props.columnId)
    },
  })
}

function mountVmColumns({
  defaultSort,
  sortQueryParam,
}: { defaultSort?: ColumnSort<'name' | 'vcpus'>; sortQueryParam?: string } = {}) {
  const controls: Partial<Record<VmColumnId, ColumnSortControl>> = {}

  const SortControlHead = defineSortControlHead(controls)

  const { result } = mountWithSetupResult(() => {
    const { HeadCells, sortItems, activeSort, toggle } = useVmColumns({
      head: () => ({
        name: () => h(SortControlHead, { columnId: 'name' }),
        description: () => h(SortControlHead, { columnId: 'description' }),
        vcpus: () => h(SortControlHead, { columnId: 'vcpus' }),
      }),
      body: (vm: Vm) => ({
        name: r => r(vm.name),
        description: r => r(vm.description),
        vcpus: r => r(vm.vcpus),
      }),
      sortBy: {
        name: (vm: Vm) => vm.name,
        vcpus: (vm: Vm) => vm.vcpus,
      },
      defaultSort,
      sortQueryParam,
    })

    return {
      result: { sortItems, activeSort, toggle, route: useRoute(), router: useRouter() },
      render: () => h('table', [h('thead', [h('tr', [h(HeadCells)])])]),
    }
  })

  function getControl(columnId: VmColumnId) {
    const control = controls[columnId]

    if (control === undefined) {
      throw new Error(`The head of the column "${columnId}" received no sort control`)
    }

    return control
  }

  return {
    ...result,
    controls,
    getControl,
    readOrder: (items = vms) => result.sortItems(items).map(vm => vm.name),
  }
}

describe('sortItems', () => {
  it('keeps the order of the items without a sort', () => {
    const { readOrder } = mountVmColumns()

    expect(readOrder()).toEqual(['Web', 'Database', 'Backup'])
  })

  it.each([
    { direction: 'asc' as const, expected: ['Backup', 'Web', 'Database'] },
    { direction: 'desc' as const, expected: ['Database', 'Web', 'Backup'] },
  ])('sorts the items in the $direction order of the default sort', ({ direction, expected }) => {
    const { readOrder } = mountVmColumns({ defaultSort: { columnId: 'vcpus', direction } })

    expect(readOrder()).toEqual(expected)
  })

  it.each([{ defaultSort: undefined }, { defaultSort: { columnId: 'name', direction: 'asc' } as const }])(
    'returns a copy without changing the items (default sort: $defaultSort)',
    ({ defaultSort }) => {
      const { sortItems } = mountVmColumns({ defaultSort })
      const items = [...vms]

      const sortedItems = sortItems(items)

      expect(sortedItems).not.toBe(items)
      expect(items).toEqual(vms)
    }
  )

  it('sorts strings in their natural order', () => {
    const { readOrder } = mountVmColumns({ defaultSort: { columnId: 'name', direction: 'asc' } })

    const items = ['vm-10', 'vm-2', 'vm-1'].map(name => ({ name, description: '', vcpus: 1 }))

    expect(readOrder(items)).toEqual(['vm-1', 'vm-2', 'vm-10'])
  })

  it.each([
    { direction: 'asc' as const, expected: ['Backup', 'Database', 'Web'] },
    { direction: 'desc' as const, expected: ['Web', 'Database', 'Backup'] },
  ])('sorts the items in the $direction order selected for a column', ({ direction, expected }) => {
    const { getControl, readOrder } = mountVmColumns()

    getControl('name').sort(direction)

    expect(readOrder()).toEqual(expected)
  })

  it('stops sorting by a column while it is hidden', async () => {
    const { getControl, toggle, readOrder } = mountVmColumns({ defaultSort: { columnId: 'name', direction: 'asc' } })

    getControl('vcpus').sort('desc')
    toggle('vcpus', false)
    await flushPromises()

    expect(readOrder()).toEqual(['Backup', 'Database', 'Web'])

    toggle('vcpus', true)
    await flushPromises()

    expect(readOrder()).toEqual(['Database', 'Web', 'Backup'])
  })
})

describe('activeSort', () => {
  it('is undefined without a sort', () => {
    const { activeSort } = mountVmColumns()

    expect(activeSort.value).toBeUndefined()
  })

  it('is the sort applied to the items', () => {
    const { activeSort, getControl } = mountVmColumns({ defaultSort: { columnId: 'name', direction: 'asc' } })

    expect(activeSort.value).toEqual({ columnId: 'name', direction: 'asc' })

    getControl('vcpus').sort('desc')

    expect(activeSort.value).toEqual({ columnId: 'vcpus', direction: 'desc' })
  })
})

describe('HeadCells', () => {
  it('provides a sort control to the heads of the columns in sortBy only', () => {
    const { controls } = mountVmColumns()

    const receivedControls = (['name', 'description', 'vcpus'] as const).map(columnId => [
      columnId,
      controls[columnId] !== undefined,
    ])

    expect(receivedControls).toEqual([
      ['name', true],
      ['description', false],
      ['vcpus', true],
    ])
  })

  it('gives each sortable head the direction of its column', () => {
    const { getControl } = mountVmColumns({ defaultSort: { columnId: 'vcpus', direction: 'desc' } })

    expect(getControl('vcpus').direction.value).toBe('desc')
    expect(getControl('name').direction.value).toBeUndefined()
  })

  it('sorts the items from the sort menu of a VtsHeaderCell head', async () => {
    const { wrapper, result } = mountWithSetupResult(() => {
      const { HeadCells, sortItems } = useVmColumns({
        body: (vm: Vm) => ({
          name: r => r(vm.name),
          description: r => r(vm.description),
          vcpus: r => r(vm.vcpus),
        }),
        sortBy: { vcpus: (vm: Vm) => vm.vcpus },
      })

      return { result: { sortItems }, render: () => h('table', [h('thead', [h('tr', [h(HeadCells)])])]) }
    })

    const vcpusHeader = wrapper.findAllComponents(UiColumnHeader).find(header => header.text() === 'vCPUs')

    await vcpusHeader?.get('button').trigger('click')
    await flushPromises()

    await findMenuItem(wrapper, 'Sort descending').get('[role="menuitemradio"]').trigger('click')
    await flushPromises()

    expect(result.sortItems(vms).map(vm => vm.name)).toEqual(['Database', 'Web', 'Backup'])
  })

  describe('with a head that does not render a sort control', () => {
    function mountWithPlainHeads() {
      return mountWithSetupResult(() => {
        const { HeadCells } = useVmColumns({
          head: () => ({
            name: () => h('th', 'Name'),
            description: () => h('th', 'Description'),
            vcpus: () => h('th', 'vCPUs'),
          }),
          body: (vm: Vm) => ({
            name: r => r(vm.name),
            description: r => r(vm.description),
            vcpus: r => r(vm.vcpus),
          }),
          sortBy: { name: (vm: Vm) => vm.name },
        })

        return { result: undefined, render: () => h('table', [h('thead', [h('tr', [h(HeadCells)])])]) }
      })
    }

    it('renders the head as is', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})

      const { wrapper } = mountWithPlainHeads()

      expect(wrapper.get('th').html()).toBe('<th>Name</th>')

      warn.mockRestore()
    })

    it('warns that the sort of the column cannot be changed', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})

      mountWithPlainHeads()

      expect(warn).toHaveBeenCalledOnce()
      expect(warn.mock.calls[0]?.[0]).toContain('"name"')

      warn.mockRestore()
    })
  })
})

describe('defaultSort', () => {
  it('only accepts a column of sortBy, which an excluded column cannot be in', () => {
    const { result } = mountWithSetupResult(() => {
      const { HeadCells, sortItems } = useVmColumns({
        exclude: ['vcpus'],
        body: (vm: Vm) => ({
          name: r => r(vm.name),
          description: r => r(vm.description),
        }),
        sortBy: { name: (vm: Vm) => vm.name },
        // @ts-expect-error `vcpus` is excluded, so not sortable
        defaultSort: { columnId: 'vcpus', direction: 'asc' },
      })

      return { result: { sortItems }, render: () => h('table', [h('thead', [h('tr', [h(HeadCells)])])]) }
    })

    expect(result.sortItems(vms).map(vm => vm.name)).toEqual(['Web', 'Database', 'Backup'])
  })
})

describe('with a sortQueryParam', () => {
  it('reads the sort from the route query param', async () => {
    const { router, readOrder } = mountVmColumns({ sortQueryParam: 'vms.sort' })

    await router.push({ query: { 'vms.sort': 'vcpus,desc' } })

    expect(readOrder()).toEqual(['Database', 'Web', 'Backup'])
  })

  it('stores the selected sort in the route query param', async () => {
    const { getControl, route } = mountVmColumns({ sortQueryParam: 'vms.sort' })

    getControl('vcpus').sort('desc')
    await flushPromises()

    expect(route.query['vms.sort']).toBe('vcpus,desc')
  })

  it('does not store the default sort in the route query param', async () => {
    const { getControl, route } = mountVmColumns({
      sortQueryParam: 'vms.sort',
      defaultSort: { columnId: 'vcpus', direction: 'asc' },
    })

    getControl('name').sort('asc')
    await flushPromises()
    getControl('vcpus').sort('asc')
    await flushPromises()

    expect(route.query['vms.sort']).toBeUndefined()
  })

  it.each(['description,asc', 'unknown,asc', 'vcpus,up', 'vcpus', '', '__proto__,asc', 'constructor,asc'])(
    'falls back to the default sort on the malformed or unsortable sort %j',
    async query => {
      const { router, readOrder } = mountVmColumns({
        sortQueryParam: 'vms.sort',
        defaultSort: { columnId: 'vcpus', direction: 'asc' },
      })

      await router.push({ query: { 'vms.sort': query } })

      expect(readOrder()).toEqual(['Backup', 'Web', 'Database'])
    }
  )
})

function findMenuItem(wrapper: VueWrapper, label: string) {
  const menuItem = wrapper.findAllComponents(MenuItem).find(item => item.text() === label)

  if (menuItem === undefined) {
    throw new Error(`No menu item "${label}"`)
  }

  return menuItem
}
