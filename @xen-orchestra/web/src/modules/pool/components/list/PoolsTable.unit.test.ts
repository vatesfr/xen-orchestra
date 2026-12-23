import PoolsTable from '@/modules/pool/components/list/PoolsTable.vue'
import type { FrontXoServer } from '@/modules/server/remote-resources/use-xo-server-collection.ts'
import { createServer } from '@/test/create-server.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import { mockXoCollections, xoCollectionsMock } from '@/test/mock-xo-collections.ts'
import { mockXoServerCollection, serverCollectionMock } from '@/test/mock-xo-server-collection.ts'
import { mockXoTaskUtils } from '@/test/mock-xo-task-utils.ts'
import { describeColumnVisibility } from '@/test/table-column-visibility.ts'
import { mount } from '@vue/test-utils'

mockXoCollections('host', 'pool')

mockXoServerCollection()

mockXoTaskUtils()

beforeEach(() => {
  xoCollectionsMock.reset()
  serverCollectionMock.reset()
})

describeColumnVisibility({
  mountTable: router =>
    mount(PoolsTable, {
      props: {
        servers: [
          createServer({ id: 'server-1' as FrontXoServer['id'], poolNameLabel: 'Paris', host: '10.0.0.2' }),
          createServer({ id: 'server-2' as FrontXoServer['id'], poolNameLabel: 'Lyon', host: '10.0.0.1' }),
        ],
      },
      global: createGlobalTestConfig({ router }),
    }),
  tableId: 'servers',
  column: { id: 'hostIp', label: t('ip-address') },
  sort: { rowLabel: t('pool'), whileShown: ['Lyon', 'Paris'], onceHidden: ['Paris', 'Lyon'] },
})
