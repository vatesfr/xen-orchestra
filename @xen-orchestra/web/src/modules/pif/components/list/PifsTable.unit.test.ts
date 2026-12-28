import type { FrontXoNetwork } from '@/modules/network/remote-resources/use-xo-network-collection.ts'
import PifsTable from '@/modules/pif/components/list/PifsTable.vue'
import type { FrontXoPif } from '@/modules/pif/remote-resources/use-xo-pif-collection.ts'
import { createNetwork } from '@/test/create-network.ts'
import { createPif } from '@/test/create-pif.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import { mockXoCollections, xoCollectionsMock } from '@/test/mock-xo-collections.ts'
import { mockXoTaskUtils } from '@/test/mock-xo-task-utils.ts'
import { describeColumnVisibility } from '@/test/table-column-visibility.ts'
import { mount } from '@vue/test-utils'

mockXoCollections('host', 'network', 'pif', 'pool')

mockXoTaskUtils()

beforeEach(() => {
  xoCollectionsMock.reset()
})

function createNetworkPif(networkName: string, device: string) {
  const network = createNetwork({ id: `network-${networkName}` as FrontXoNetwork['id'], name_label: networkName })

  xoCollectionsMock.networks.value.push(network)

  return createPif({ id: `pif-${device}` as FrontXoPif['id'], $network: network.id, device })
}

describeColumnVisibility({
  mountTable: router =>
    mount(PifsTable, {
      props: { pifs: [createNetworkPif('Admin', 'eth1'), createNetworkPif('Storage', 'eth0')] },
      global: createGlobalTestConfig({ router }),
    }),
  tableId: 'pifs',
  column: { id: 'device', label: t('device') },
  sort: { rowLabel: t('network'), whileShown: ['Storage', 'Admin'], onceHidden: ['Admin', 'Storage'] },
})
