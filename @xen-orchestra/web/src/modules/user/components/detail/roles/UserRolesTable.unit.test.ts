import UserRolesTable from '@/modules/user/components/detail/roles/UserRolesTable.vue'
import { createRole } from '@/test/create-role.ts'
import { createUser } from '@/test/create-user.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import { mockXoAccessCollections } from '@/test/mock-xo-access-collections.ts'
import { describeColumnVisibility } from '@/test/table-column-visibility.ts'
import { mount } from '@vue/test-utils'

mockXoAccessCollections('group', 'role')

describeColumnVisibility({
  mountTable: router =>
    mount(UserRolesTable, {
      props: { user: createUser(), roles: [{ ...createRole(), isDirect: true, inheritedFromGroups: [] }] },
      global: createGlobalTestConfig({ router }),
    }),
  tableId: 'user-roles',
  column: { id: 'description', label: t('description') },
})
