import RoleGroupsTable from '@/modules/role/components/detail/groups/RoleGroupsTable.vue'
import { createGroup } from '@/test/create-group.ts'
import { createRole } from '@/test/create-role.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import { mockXoAccessCollections } from '@/test/mock-xo-access-collections.ts'
import { describeColumnVisibility } from '@/test/table-column-visibility.ts'
import { mount } from '@vue/test-utils'

mockXoAccessCollections('group', 'role')

describeColumnVisibility({
  mountTable: router =>
    mount(RoleGroupsTable, {
      props: { role: createRole(), groups: [createGroup()] },
      global: createGlobalTestConfig({ router }),
    }),
  tableId: 'role-groups',
  column: { id: 'users', label: t('users') },
})
