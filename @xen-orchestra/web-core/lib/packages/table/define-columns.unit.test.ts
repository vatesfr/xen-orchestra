import UiColumnHeader from '@core/components/ui/column-header/UiColumnHeader.vue'
import { type ColumnSortControl, useColumnSortControl } from '@core/packages/table/column-sort-control.ts'
import {
  type ColumnVisibilityControl,
  useColumnVisibilityControl,
} from '@core/packages/table/column-visibility-control.ts'
import { defineColumns } from '@core/packages/table/define-columns.ts'
import type { ColumnSort, TableColumnVisibility } from '@core/packages/table/types.ts'
import { createTableColumnVisibility } from '@core/packages/table/use-table-column-visibility.ts'
import { useTableSort } from '@core/packages/table/use-table-sort.ts'
import { useNumberColumn } from '@core/tables/column-definitions/number-column.ts'
import { useTextColumn } from '@core/tables/column-definitions/text-column.ts'
import { findMenuItem } from '@core-test/find-menu-item.ts'
import { mountWithSetup, mountWithSetupResult } from '@core-test/mount-with-setup.ts'
import { flushPromises } from '@vue/test-utils'
import { defineComponent, h, nextTick, type PropType, ref } from 'vue'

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
      columns: ['name', 'description', 'vcpus'],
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

describe('columns', () => {
  it('renders the given columns only, in the given order', () => {
    const wrapper = mountWithSetup(() => {
      const { HeadCells, BodyCells } = useVmColumns({
        columns: ['vcpus', 'name'],
        body: (vm: Vm) => ({
          name: r => r(vm.name),
          vcpus: r => r(vm.vcpus),
        }),
      })

      return () =>
        h('table', [h('thead', [h('tr', [h(HeadCells)])]), h('tbody', [h('tr', [h(BodyCells, { item: vms[0] })])])])
    })

    expect(wrapper.findAll('thead th').map(head => head.text())).toEqual(['vCPUs', 'Name'])
    expect(wrapper.findAll('tbody td').map(cell => cell.text())).toEqual(['4', 'Web'])
  })

  it('only accepts head keys that are in columns', () => {
    mountWithSetup(() => {
      const body = () => ({ name: () => h('td') })

      useVmColumns({
        columns: ['name'],
        // @ts-expect-error `vcpus` isn't in `columns`
        head: () => ({ name: () => h('th'), vcpus: () => h('th') }),
        body,
      })

      useVmColumns({
        columns: ['name'],
        // @ts-expect-error `unknown` isn't a column
        head: () => ({ name: () => h('th'), unknown: () => h('th') }),
        body,
      })

      useVmColumns({
        columns: ['name'],
        // @ts-expect-error `unknown` isn't a column
        head: () => ({ unknown: () => h('th') }),
        body,
      })

      return () => null
    })
  })

  it('only accepts a body with exactly the keys that are in columns', () => {
    mountWithSetup(() => {
      useVmColumns({
        columns: ['name'],
        // @ts-expect-error `vcpus` isn't in `columns`
        body: () => ({ name: () => h('td'), vcpus: () => h('td') }),
      })

      useVmColumns({
        columns: ['name'],
        // @ts-expect-error `unknown` isn't a column
        body: () => ({ name: () => h('td'), unknown: () => h('td') }),
      })

      useVmColumns({
        columns: ['name', 'vcpus'],
        // @ts-expect-error `vcpus` is missing
        body: () => ({ name: () => h('td') }),
      })

      return () => null
    })
  })

  it('requires the head of a column whose head needs an argument', () => {
    const useLabelColumns = defineColumns(() => ({
      label: { renderHead: (label: string) => h('th', label), renderBody: () => h('td') },
    }))

    mountWithSetup(() => {
      const body = () => ({ label: () => h('td') })

      useLabelColumns({ columns: ['label'], head: () => ({ label: r => r('Label') }), body })

      // @ts-expect-error `head` is missing
      useLabelColumns({ columns: ['label'], body })

      return () => null
    })
  })
})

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
        columns: ['name', 'description', 'vcpus'],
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
        columns: ['name', 'description', 'vcpus'],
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

describe('column visibility control', () => {
  const useSelectableVmColumns = defineColumns(() => ({
    selection: useTextColumn(),
    name: useTextColumn({ headerLabel: 'Name' }),
    description: useTextColumn({ headerLabel: 'Description' }),
    vcpus: useNumberColumn({ headerLabel: 'vCPUs' }),
  }))

  function mountSelectableVmColumns({ columnVisibility }: { columnVisibility?: TableColumnVisibility } = {}) {
    const captured: { control?: ColumnVisibilityControl } = {}

    const ControlHead = defineComponent({
      setup() {
        captured.control = useColumnVisibilityControl()

        return () => h('th')
      },
    })

    const { wrapper, result } = mountWithSetupResult(() => {
      const { HeadCells, BodyCells, toggle, visibilityControl } = useSelectableVmColumns({
        columns: ['selection', 'name', 'description', 'vcpus'],
        columnVisibility,
        head: () => ({ selection: () => h(ControlHead) }),
        body: (vm: Vm) => ({
          selection: r => r(''),
          name: r => r(vm.name),
          description: r => r(vm.description),
          vcpus: r => r(vm.vcpus),
        }),
      })

      return {
        result: { toggle, visibilityControl },
        render: () =>
          h('table', [h('thead', [h('tr', [h(HeadCells)])]), h('tbody', [h('tr', [h(BodyCells, { item: vms[0] })])])]),
      }
    })

    function getControl() {
      if (captured.control === undefined) {
        throw new Error('The heads received no column visibility control')
      }

      return captured.control
    }

    return {
      control: captured.control,
      returnedControl: result.visibilityControl,
      toggle: result.toggle,
      getControl,
      readHeads: () => wrapper.findAll('thead th').map(head => head.text()),
      countBodyCells: () => wrapper.findAll('tbody td').length,
    }
  }

  it('is only provided to the heads of a columns set with columnVisibility', () => {
    expect(mountSelectableVmColumns().control).toBeUndefined()
    expect(mountSelectableVmColumns({ columnVisibility: createTableColumnVisibility() }).control).toBeDefined()
  })

  it('returns the control it provides to the heads', () => {
    const { control, returnedControl } = mountSelectableVmColumns({ columnVisibility: createTableColumnVisibility() })

    expect(returnedControl).toBe(control)
  })

  it('lists the columns with a label, except the first one', () => {
    const { getControl } = mountSelectableVmColumns({ columnVisibility: createTableColumnVisibility() })

    expect(getControl().columns.value).toEqual([
      { id: 'description', label: 'Description', visible: true },
      { id: 'vcpus', label: 'vCPUs', visible: true },
    ])
  })

  it('hides a column from the head and body cells, and shows it again', async () => {
    const { getControl, readHeads, countBodyCells } = mountSelectableVmColumns({
      columnVisibility: createTableColumnVisibility(),
    })

    getControl().toggle('description', false)
    await nextTick()

    expect(readHeads()).toEqual(['', 'Name', 'vCPUs'])
    expect(countBodyCells()).toBe(3)
    expect(getControl().columns.value.find(column => column.id === 'description')?.visible).toBe(false)

    getControl().toggle('description', true)
    await nextTick()

    expect(readHeads()).toEqual(['', 'Name', 'Description', 'vCPUs'])
  })

  it('never hides the locked column', async () => {
    const { getControl, readHeads } = mountSelectableVmColumns({ columnVisibility: createTableColumnVisibility() })

    getControl().toggle('name', false)
    getControl().hideAll()
    await nextTick()

    expect(readHeads()).toEqual(['', 'Name'])
  })

  it('never hides a column without a label', async () => {
    const savedColumnIds = new Set<string>()
    const { toggle, readHeads } = mountSelectableVmColumns({
      columnVisibility: createTableColumnVisibility(ref(savedColumnIds)),
    })

    toggle('selection', false)
    await nextTick()

    expect(readHeads()).toEqual(['', 'Name', 'Description', 'vCPUs'])
    expect([...savedColumnIds]).toEqual([])
  })

  it('shows every column again with showAll', async () => {
    const { getControl, readHeads } = mountSelectableVmColumns({ columnVisibility: createTableColumnVisibility() })

    getControl().hideAll()
    await nextTick()
    getControl().showAll()
    await nextTick()

    expect(readHeads()).toEqual(['', 'Name', 'Description', 'vCPUs'])
  })

  it('changes the column visibility it is given', async () => {
    const columnVisibility = createTableColumnVisibility()
    const { getControl } = mountSelectableVmColumns({ columnVisibility })

    getControl().toggle('description', false)
    await nextTick()

    expect([...columnVisibility.hiddenColumnIds.value]).toEqual(['description'])
  })

  it('shows the locked column and leaves it out of the hidden columns', async () => {
    const columnVisibility = createTableColumnVisibility(ref(new Set(['name', 'vcpus'])))
    const { readHeads } = mountSelectableVmColumns({ columnVisibility })

    expect(readHeads()).toEqual(['', 'Name', 'Description'])
    expect([...columnVisibility.hiddenColumnIds.value]).toEqual(['vcpus'])

    columnVisibility.setVisible('name', false)
    await nextTick()

    expect(readHeads()).toEqual(['', 'Name', 'Description'])
    expect([...columnVisibility.hiddenColumnIds.value]).toEqual(['vcpus'])
  })
})
