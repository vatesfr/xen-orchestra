import RoleUsersTable from '@/modules/role/components/detail/users/RoleUsersTable.vue'
import { createRole } from '@/test/create-role.ts'
import { createUser } from '@/test/create-user.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import { mockXoAccessCollections } from '@/test/mock-xo-access-collections.ts'
import { describeColumnVisibility } from '@/test/table-column-visibility.ts'
import { mount } from '@vue/test-utils'

mockXoAccessCollections('role', 'user')

describeColumnVisibility({
  mountTable: router =>
    mount(RoleUsersTable, {
      props: { role: createRole(), users: [{ ...createUser(), isDirect: true }] },
      global: createGlobalTestConfig({ router }),
    }),
  tableId: 'role-users',
  column: { id: 'email', label: t('email') },
})
