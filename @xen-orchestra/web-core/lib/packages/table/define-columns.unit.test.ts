import UiColumnHeader from '@core/components/ui/column-header/UiColumnHeader.vue'
import { type ColumnSortControl, useColumnSortControl } from '@core/packages/table/column-sort-control.ts'
import { defineColumns } from '@core/packages/table/define-columns.ts'
import type { ColumnSort } from '@core/packages/table/types.ts'
import { useTableSort } from '@core/packages/table/use-table-sort.ts'
import { useNumberColumn } from '@core/tables/column-definitions/number-column.ts'
import { useTextColumn } from '@core/tables/column-definitions/text-column.ts'
import { findMenuItem } from '@core-test/find-menu-item.ts'
import { mountWithSetup, mountWithSetupResult } from '@core-test/mount-with-setup.ts'
import { flushPromises } from '@vue/test-utils'
import { defineComponent, h, type PropType } from 'vue'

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

type VmColumnsSort = NonNullable<Parameters<typeof useVmColumns>[0]['sort']>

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

function mountVmColumns({ defaultSort }: { defaultSort?: ColumnSort<'name' | 'vcpus'> } = {}) {
  const controls: Partial<Record<VmColumnId, ColumnSortControl>> = {}

  const SortControlHead = defineSortControlHead(controls)

  const { result } = mountWithSetupResult(() => {
    const sort = useTableSort({
      sortBy: {
        name: (vm: Vm) => vm.name,
        vcpus: (vm: Vm) => vm.vcpus,
      },
      defaultSort,
    })

    const { HeadCells } = useVmColumns({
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
      sort,
    })

    return {
      result: {
        sortItems: sort.sortItems,
      },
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

describe('sort control', () => {
  it.each([
    { direction: 'asc' as const, expected: ['Backup', 'Database', 'Web'] },
    { direction: 'desc' as const, expected: ['Web', 'Database', 'Backup'] },
  ])('sorts the items in the $direction order selected for a column', ({ direction, expected }) => {
    const { getControl, readOrder } = mountVmColumns()

    getControl('name').sort(direction)

    expect(readOrder()).toEqual(expected)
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
      const sort = useTableSort({ sortBy: { vcpus: (vm: Vm) => vm.vcpus } })

      const { HeadCells } = useVmColumns({
        body: (vm: Vm) => ({
          name: r => r(vm.name),
          description: r => r(vm.description),
          vcpus: r => r(vm.vcpus),
        }),
        sort,
      })

      return {
        result: { sortItems: sort.sortItems },
        render: () => h('table', [h('thead', [h('tr', [h(HeadCells)])])]),
      }
    })

    const vcpusHeader = wrapper.findAllComponents(UiColumnHeader).find(header => header.text() === 'vCPUs')

    await vcpusHeader?.get('button').trigger('click')
    await flushPromises()

    await findMenuItem(wrapper, 'Sort descending').get('[role="menuitemradio"]').trigger('click')
    await flushPromises()

    expect(result.sortItems(vms).map(vm => vm.name)).toEqual(['Database', 'Web', 'Backup'])
  })

  it('renders a head that does not render a sort control as is', () => {
    const wrapper = mountWithSetup(() => {
      const sort = useTableSort({ sortBy: { name: (vm: Vm) => vm.name } })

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
        sort,
      })

      return () => h('table', [h('thead', [h('tr', [h(HeadCells)])])])
    })

    expect(wrapper.get('th').html()).toBe('<th>Name</th>')
  })
})

describe('sort', () => {
  it('only accepts sortBy keys that are columns of the table', () => {
    mountWithSetup(() => {
      const sort = useTableSort({
        sortBy: { name: (vm: Vm) => vm.name, unknown: (vm: Vm) => vm.name },
      })

      // @ts-expect-error `unknown` isn't a column
      const columnsSort: VmColumnsSort = sort

      expect(columnsSort).toBe(sort)

      return () => null
    })
  })
})
