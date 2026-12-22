import VifsTable from '@/modules/vif/components/VifsTable.vue'
import type { FrontXoVif } from '@/modules/vif/remote-resources/use-xo-vif-collection.ts'
import { createVif } from '@/test/create-vif.ts'
import { createVm } from '@/test/create-vm.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import { mockXoCollections, xoCollectionsMock } from '@/test/mock-xo-collections.ts'
import { mockXoTaskUtils } from '@/test/mock-xo-task-utils.ts'
import { mockXoVmCollection, vmCollectionMock } from '@/test/mock-xo-vm-collection.ts'
import { mockXoVmDeviceCollections, vmDeviceCollectionsMock } from '@/test/mock-xo-vm-device-collections.ts'
import { describeColumnVisibility } from '@/test/table-column-visibility.ts'
import { mount } from '@vue/test-utils'

mockXoCollections('network')

mockXoVmCollection()

mockXoVmDeviceCollections('vif')

mockXoTaskUtils()

beforeEach(() => {
  xoCollectionsMock.reset()
  vmCollectionMock.reset()
  vmDeviceCollectionsMock.reset()
})

describeColumnVisibility({
  mountTable: router =>
    mount(VifsTable, {
      props: {
        vifs: [
          createVif({ id: 'vif-1' as FrontXoVif['id'], device: '1', MAC: '00:00:00:00:00:01' }),
          createVif({ id: 'vif-0' as FrontXoVif['id'], device: '0', MAC: '00:00:00:00:00:00' }),
        ],
        vm: createVm(),
      },
      global: createGlobalTestConfig({ router }),
    }),
  tableId: 'vifs',
  column: { id: 'device', label: t('device') },
  sort: {
    rowLabel: t('mac-addresses'),
    whileShown: ['00:00:00:00:00:00', '00:00:00:00:00:01'],
    onceHidden: ['00:00:00:00:00:01', '00:00:00:00:00:00'],
  },
})
