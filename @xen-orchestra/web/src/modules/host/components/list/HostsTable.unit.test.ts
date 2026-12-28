import HostsTable from '@/modules/host/components/list/HostsTable.vue'
import type { FrontXoHost } from '@/modules/host/remote-resources/use-xo-host-collection.ts'
import { createHost } from '@/test/create-host.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import { mockXoCollections, xoCollectionsMock } from '@/test/mock-xo-collections.ts'
import { describeColumnVisibility } from '@/test/table-column-visibility.ts'
import { mount } from '@vue/test-utils'

mockXoCollections('host', 'pbd', 'pif', 'pool')

beforeEach(() => {
  xoCollectionsMock.reset()
})

describeColumnVisibility({
  mountTable: router =>
    mount(HostsTable, {
      props: {
        hosts: [
          createHost({ id: 'host-1' as FrontXoHost['id'], name_label: 'Alpha', name_description: 'Storage' }),
          createHost({ id: 'host-2' as FrontXoHost['id'], name_label: 'Beta', name_description: 'Compute' }),
        ],
      },
      global: createGlobalTestConfig({ router }),
    }),
  tableId: 'hosts',
  column: { id: 'description', label: t('description') },
  sort: { rowLabel: t('host'), whileShown: ['Beta', 'Alpha'], onceHidden: ['Alpha', 'Beta'] },
})
