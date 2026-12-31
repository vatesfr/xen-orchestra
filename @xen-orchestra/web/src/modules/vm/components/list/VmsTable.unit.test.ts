import VmsTable from '@/modules/vm/components/list/VmsTable.vue'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { createTestRouter } from '@/test/create-test-router.ts'
import { createVm } from '@/test/create-vm.ts'
import { findTableColumn, findTableHeaders } from '@/test/find-table-cells.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import { readLocalStorageJson } from '@/test/local-storage.ts'
import { mockXoVmDeviceCollections, vmDeviceCollectionsMock } from '@/test/mock-xo-vm-device-collections.ts'
import VtsTableProperties from '@core/components/table/VtsTableProperties.vue'
import { mount, type VueWrapper } from '@vue/test-utils'
import { nextTick } from 'vue'

mockXoVmDeviceCollections('vbd', 'vdi')

beforeEach(() => {
  vmDeviceCollectionsMock.reset()
})

function createNamedVm(name: string, vcpus: number) {
  return createVm({ id: name as FrontXoVm['id'], name_label: name, CPUs: { max: vcpus, number: vcpus } })
}

async function mountTable({ sort }: { sort?: string } = {}) {
  const router = createTestRouter()
  await router.push({ path: '/', query: { 'vms.sort': sort } })

  return mount(VmsTable, {
    props: { vms: [createNamedVm('Alpha', 4), createNamedVm('Beta', 2)] },
    global: createGlobalTestConfig({ router, stubs: { VmsBulkActions: true, VtsQueryBuilder: true } }),
  })
}

async function hideColumn(wrapper: VueWrapper, columnId: string) {
  wrapper.getComponent(VtsTableProperties).vm.$emit('toggle', columnId, false)
  await nextTick()
}

it('lets the user choose every column but the VM name', async () => {
  const wrapper = await mountTable()

  expect(
    wrapper
      .getComponent(VtsTableProperties)
      .props('properties')
      .map(({ label }) => label)
  ).toEqual([t('ip-addresses'), t('vcpus'), t('ram'), t('disk-space'), t('tags')])
})

it('hides a column, and remembers it', async () => {
  const wrapper = await mountTable()

  expect(findTableHeaders(wrapper)).toContain(t('vcpus'))

  await hideColumn(wrapper, 'vcpus')

  expect(findTableHeaders(wrapper)).not.toContain(t('vcpus'))
  expect(readLocalStorageJson('vms.hidden-columns')).toEqual(['vcpus'])
})

it('goes back to the sort by name once the sorted column is hidden', async () => {
  const wrapper = await mountTable({ sort: 'vcpus,asc' })

  expect(findTableColumn(wrapper, t('vm'))).toEqual(['Beta', 'Alpha'])

  await hideColumn(wrapper, 'vcpus')

  expect(findTableColumn(wrapper, t('vm'))).toEqual(['Alpha', 'Beta'])
})
