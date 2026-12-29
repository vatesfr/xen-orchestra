import VtsTableProperties from '@core/components/table/VtsTableProperties.vue'
import { defineColumns } from '@core/packages/table/define-columns.ts'
import type { TableColumnVisibility } from '@core/packages/table/types.ts'
import { createTableColumnVisibility } from '@core/packages/table/use-table-column-visibility.ts'
import { useActionColumn } from '@core/tables/column-definitions/action-column.ts'
import { useNumberColumn } from '@core/tables/column-definitions/number-column.ts'
import { useTextColumn } from '@core/tables/column-definitions/text-column.ts'
import { mountWithSetup } from '@core-test/mount-with-setup.ts'
import { h, nextTick } from 'vue'

type Vm = { name: string; vcpus: number }

const useVmColumns = defineColumns(() => ({
  name: useTextColumn({ headerLabel: 'Name' }),
  vcpus: useNumberColumn({ headerLabel: 'vCPUs' }),
  actions: useActionColumn({}),
}))

function mountVmColumns({
  columns = ['name', 'vcpus', 'actions'],
  columnVisibility,
}: { columns?: ('name' | 'vcpus' | 'actions')[]; columnVisibility?: TableColumnVisibility } = {}) {
  const wrapper = mountWithSetup(() => {
    const { HeadCells } = useVmColumns({
      columns,
      columnVisibility,
      body: (vm: Vm) => ({
        name: r => r(vm.name),
        vcpus: r => r(vm.vcpus),
        actions: r => r({ onClick: () => {} }),
      }),
    })

    return () => h('table', [h('thead', [h('tr', [h(HeadCells)])])])
  })

  return {
    wrapper,
    readHeads: () => wrapper.findAll('thead th').map(head => head.text()),
  }
}

it('renders no properties button without column visibility', () => {
  const { wrapper } = mountVmColumns()

  expect(wrapper.findComponent(VtsTableProperties).exists()).toBe(false)
})

it('renders no properties button when no column can be hidden', () => {
  const { wrapper } = mountVmColumns({ columns: ['name', 'actions'], columnVisibility: createTableColumnVisibility() })

  expect(wrapper.findComponent(VtsTableProperties).exists()).toBe(false)
})

it('gives the properties button the columns, except the locked one', () => {
  const { wrapper } = mountVmColumns({ columnVisibility: createTableColumnVisibility() })

  expect(wrapper.getComponent(VtsTableProperties).props('properties')).toEqual([
    { id: 'vcpus', label: 'vCPUs', visible: true },
  ])
})

it('shows and hides the columns from the properties button', async () => {
  const { wrapper, readHeads } = mountVmColumns({ columnVisibility: createTableColumnVisibility() })
  const button = wrapper.getComponent(VtsTableProperties)

  button.vm.$emit('toggle', 'vcpus', false)
  await nextTick()

  expect(readHeads()).toEqual(['Name', ''])

  button.vm.$emit('showAll')
  await nextTick()

  expect(readHeads()).toEqual(['Name', 'vCPUs', ''])

  button.vm.$emit('hideAll')
  await nextTick()

  expect(readHeads()).toEqual(['Name', ''])
})
