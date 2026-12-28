import VdisTable from '@/modules/vdi/components/list/VdisTable.vue'
import type { FrontXoVdi } from '@/modules/vdi/remote-resources/use-xo-vdi-collection.ts'
import { VDI_PAGE_CONTEXT } from '@/shared/constants.ts'
import { createVdi } from '@/test/create-vdi.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import { mockXoCollections, xoCollectionsMock } from '@/test/mock-xo-collections.ts'
import { mockXoTaskUtils } from '@/test/mock-xo-task-utils.ts'
import { mockXoVmDeviceCollections, vmDeviceCollectionsMock } from '@/test/mock-xo-vm-device-collections.ts'
import { describeColumnVisibility } from '@/test/table-column-visibility.ts'
import { mount } from '@vue/test-utils'

mockXoCollections('host', 'pbd', 'pool', 'sr')

mockXoVmDeviceCollections('vbd', 'vdi')

mockXoTaskUtils()

beforeEach(() => {
  xoCollectionsMock.reset()
  vmDeviceCollectionsMock.reset()
})

describeColumnVisibility({
  mountTable: router =>
    mount(VdisTable, {
      props: {
        vdis: [
          createVdi({ id: 'vdi-1' as FrontXoVdi['id'], name_label: 'Root', name_description: 'System' }),
          createVdi({ id: 'vdi-2' as FrontXoVdi['id'], name_label: 'Data', name_description: 'Database' }),
        ],
        fromContext: VDI_PAGE_CONTEXT.SR,
      },
      global: createGlobalTestConfig({ router }),
    }),
  tableId: 'vdis',
  column: { id: 'description', label: t('description') },
  sort: { rowLabel: t('vdis'), whileShown: ['Data', 'Root'], onceHidden: ['Root', 'Data'] },
})
