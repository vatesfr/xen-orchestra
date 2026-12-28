import TrafficRulesTable from '@/modules/traffic-rules/components/TrafficRulesTable.vue'
import { createTrafficRule } from '@/test/create-traffic-rule.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import { mockXoCollections, xoCollectionsMock } from '@/test/mock-xo-collections.ts'
import { mockXoVmCollection, vmCollectionMock } from '@/test/mock-xo-vm-collection.ts'
import { mockXoVmDeviceCollections, vmDeviceCollectionsMock } from '@/test/mock-xo-vm-device-collections.ts'
import { describeColumnVisibility } from '@/test/table-column-visibility.ts'
import { mount } from '@vue/test-utils'

mockXoCollections('network')

mockXoVmCollection()

mockXoVmDeviceCollections('vif')

beforeEach(() => {
  xoCollectionsMock.reset()
  vmCollectionMock.reset()
  vmDeviceCollectionsMock.reset()
})

describeColumnVisibility({
  mountTable: router =>
    mount(TrafficRulesTable, {
      props: {
        rules: [
          { ...createTrafficRule({ id: 'network:network-1:0', protocol: 'UDP', ipRange: '10.0.0.0/24' }), rank: 1 },
          { ...createTrafficRule({ id: 'network:network-1:1', protocol: 'TCP', ipRange: '10.0.1.0/24' }), rank: 2 },
        ],
      },
      global: createGlobalTestConfig({ router }),
    }),
  tableId: 'trafficRules',
  column: { id: 'protocol', label: t('protocol:port') },
  sort: {
    rowLabel: t('target'),
    whileShown: ['10.0.1.0/24', '10.0.0.0/24'],
    onceHidden: ['10.0.0.0/24', '10.0.1.0/24'],
  },
})
