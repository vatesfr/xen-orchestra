import NetworksTable from '@/modules/network/components/NetworksTable.vue'
import type { FrontXoNetwork } from '@/modules/network/remote-resources/use-xo-network-collection.ts'
import type { FrontXoPif } from '@/modules/pif/remote-resources/use-xo-pif-collection.ts'
import { createNetwork } from '@/test/create-network.ts'
import { createPif } from '@/test/create-pif.ts'
import { createTestRouter } from '@/test/create-test-router.ts'
import { findTableColumn } from '@/test/find-table-cells.ts'
import { findTitles } from '@/test/find-titles.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import { mockXoCollections, xoCollectionsMock } from '@/test/mock-xo-collections.ts'
import { mockXoVmDeviceCollections } from '@/test/mock-xo-vm-device-collections.ts'
import { describeColumnVisibility } from '@/test/table-column-visibility.ts'
import UiAlert from '@core/components/ui/alert/UiAlert.vue'
import { mount } from '@vue/test-utils'

mockXoCollections('host', 'pif')

mockXoVmDeviceCollections('vif')

beforeEach(() => {
  xoCollectionsMock.reset()
})

function mountTable(type?: 'internal' | 'private', networks: FrontXoNetwork[] = [], router = createTestRouter()) {
  return mount(NetworksTable, { props: { networks, type }, global: createGlobalTestConfig({ router }) })
}

function findAlerts(wrapper: ReturnType<typeof mountTable>) {
  return wrapper.findAllComponents(UiAlert).map(alert => alert.text())
}

it('titles the networks of the pool, without alert', () => {
  const wrapper = mountTable()

  expect(findTitles(wrapper)).toEqual([t('networks')])
  expect(findAlerts(wrapper)).toEqual([])
})

it('titles the private networks, without alert', () => {
  const wrapper = mountTable('private')

  expect(findTitles(wrapper)).toEqual([t('private-network', 2)])
  expect(findAlerts(wrapper)).toEqual([])
})

it('titles the internal networks, and explains what they are', () => {
  const wrapper = mountTable('internal')

  expect(findTitles(wrapper)).toEqual([t('host-internal-networks')])
  expect(findAlerts(wrapper)).toEqual([t('host-internal-networks-info')])
})

describe('sort', () => {
  function createNetworks(names: string[]) {
    return names.map(name => createNetwork({ id: `network-${name}` as FrontXoNetwork['id'], name_label: name }))
  }

  it('lists the networks by name', () => {
    const wrapper = mountTable(undefined, createNetworks(['Storage', 'Admin', 'Public']))

    expect(findTableColumn(wrapper, t('name'))).toEqual(['Admin', 'Public', 'Storage'])
  })

  function createNetworkPif(networkName: string, vlan: number) {
    return createPif({
      id: `pif-${networkName}` as FrontXoPif['id'],
      $network: `network-${networkName}` as FrontXoPif['$network'],
      vlan,
    })
  }

  it('sorts the networks without VLAN first and without PIF last by VLAN', async () => {
    xoCollectionsMock.pifs.value = [
      createNetworkPif('Admin', 20),
      createNetworkPif('Backup', 10),
      createNetworkPif('Storage', -1),
    ]

    const router = createTestRouter()

    await router.push({ path: '/', query: { 'networks.sort': 'vlan,asc' } })

    const wrapper = mountTable(undefined, createNetworks(['Admin', 'Public', 'Backup', 'Storage']), router)

    expect(findTableColumn(wrapper, t('name'))).toEqual(['Storage', 'Backup', 'Admin', 'Public'])
  })
})

describe.each([
  { type: undefined, tableId: 'networks' },
  { type: 'private' as const, tableId: 'private-networks' },
  { type: 'internal' as const, tableId: 'internal-networks' },
])('$tableId', ({ type, tableId }) => {
  describeColumnVisibility({
    mountTable: router =>
      mountTable(
        type,
        [
          createNetwork({ id: 'network-1' as FrontXoNetwork['id'], name_label: 'Admin', name_description: 'Staff' }),
          createNetwork({
            id: 'network-2' as FrontXoNetwork['id'],
            name_label: 'Storage',
            name_description: 'Backups',
          }),
        ],
        router
      ),
    tableId,
    column: { id: 'description', label: t('description') },
    sort: { rowLabel: t('name'), whileShown: ['Storage', 'Admin'], onceHidden: ['Admin', 'Storage'] },
  })
})
