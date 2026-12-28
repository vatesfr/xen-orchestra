import RolesTable from '@/modules/role/components/list/RolesTable.vue'
import { createRole } from '@/test/create-role.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import { mockXoAccessCollections } from '@/test/mock-xo-access-collections.ts'
import { describeColumnVisibility } from '@/test/table-column-visibility.ts'
import { mount } from '@vue/test-utils'

mockXoAccessCollections('group', 'role')

describeColumnVisibility({
  mountTable: router =>
    mount(RolesTable, {
      props: { roles: [createRole()] },
      global: createGlobalTestConfig({ router }),
    }),
  tableId: 'roles',
  column: { id: 'description', label: t('description') },
})
