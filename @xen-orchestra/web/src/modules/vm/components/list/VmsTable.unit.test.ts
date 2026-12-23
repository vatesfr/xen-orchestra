import VmsTable from '@/modules/vm/components/list/VmsTable.vue'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { createVm } from '@/test/create-vm.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import { mockXoVmDeviceCollections, vmDeviceCollectionsMock } from '@/test/mock-xo-vm-device-collections.ts'
import { describeColumnVisibility } from '@/test/table-column-visibility.ts'
import VtsTableProperties from '@core/components/table/VtsTableProperties.vue'
import { mount } from '@vue/test-utils'
import type { Router } from 'vue-router'

mockXoVmDeviceCollections('vbd', 'vdi')

beforeEach(() => {
  vmDeviceCollectionsMock.reset()
})

function createNamedVm(name: string, vcpus: number) {
  return createVm({ id: name as FrontXoVm['id'], name_label: name, CPUs: { max: vcpus, number: vcpus } })
}

function mountTable(router?: Router) {
  return mount(VmsTable, {
    props: { vms: [createNamedVm('Alpha', 4), createNamedVm('Beta', 2)] },
    global: createGlobalTestConfig({ router, stubs: { VmsBulkActions: true, VtsQueryBuilder: true } }),
  })
}

describeColumnVisibility({
  mountTable,
  tableId: 'vms',
  column: { id: 'vcpus', label: t('vcpus') },
  sort: { rowLabel: t('vm'), whileShown: ['Beta', 'Alpha'], onceHidden: ['Alpha', 'Beta'] },
})

it('lets the user choose every column but the VM name', () => {
  const wrapper = mountTable()

  expect(
    wrapper
      .getComponent(VtsTableProperties)
      .props('properties')
      .map(({ label }) => label)
  ).toEqual([t('ip-addresses'), t('vcpus'), t('ram'), t('disk-space'), t('tags')])
})
