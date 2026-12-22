import StorageRepositoriesTable from '@/modules/storage-repository/components/list/StorageRepositoriesTable.vue'
import type { FrontXoSr } from '@/modules/storage-repository/remote-resources/use-xo-sr-collection.ts'
import { createSr } from '@/test/create-sr.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import { mockXoCollections, xoCollectionsMock } from '@/test/mock-xo-collections.ts'
import { mockXoRoutes } from '@/test/mock-xo-routes.ts'
import { mockXoTaskUtils } from '@/test/mock-xo-task-utils.ts'
import { describeColumnVisibility } from '@/test/table-column-visibility.ts'
import { SR_SCOPE_TYPE } from '@core/types/storage-repository.type.ts'
import { mount } from '@vue/test-utils'

mockXoCollections('host', 'pbd', 'pool', 'sr')

mockXoRoutes()

mockXoTaskUtils()

beforeEach(() => {
  xoCollectionsMock.reset()
})

describeColumnVisibility({
  mountTable: router =>
    mount(StorageRepositoriesTable, {
      props: {
        srs: [
          createSr({ id: 'sr-1' as FrontXoSr['id'], name_label: 'Archives', name_description: 'NFS share' }),
          createSr({ id: 'sr-2' as FrontXoSr['id'], name_label: 'Production', name_description: 'Local disks' }),
        ],
        scope: { type: SR_SCOPE_TYPE.POOL },
      },
      global: createGlobalTestConfig({ router }),
    }),
  tableId: 'srs',
  column: { id: 'description', label: t('description') },
  sort: {
    rowLabel: t('storage-repository'),
    whileShown: ['Production', 'Archives'],
    onceHidden: ['Archives', 'Production'],
  },
})
