import ProxiesTable from '@/modules/proxy/components/list/ProxiesTable.vue'
import { createProxy } from '@/test/create-proxy.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import { mockXoRoutes } from '@/test/mock-xo-routes.ts'
import { mockXoVmCollection } from '@/test/mock-xo-vm-collection.ts'
import { describeColumnVisibility } from '@/test/table-column-visibility.ts'
import { mount } from '@vue/test-utils'

mockXoRoutes()

mockXoVmCollection()

describeColumnVisibility({
  mountTable: router =>
    mount(ProxiesTable, {
      props: { proxies: [createProxy()], busy: false, error: false },
      global: createGlobalTestConfig({ router }),
    }),
  tableId: 'proxies',
  column: { id: 'version', label: t('version') },
})
