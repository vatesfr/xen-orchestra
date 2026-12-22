import GroupUsersTable from '@/modules/group/components/detail/users/GroupUsersTable.vue'
import { createGroup } from '@/test/create-group.ts'
import { createUser } from '@/test/create-user.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import { mockXoAccessCollections } from '@/test/mock-xo-access-collections.ts'
import { describeColumnVisibility } from '@/test/table-column-visibility.ts'
import { mount } from '@vue/test-utils'

mockXoAccessCollections('group', 'user')

describeColumnVisibility({
  mountTable: router =>
    mount(GroupUsersTable, {
      props: { group: createGroup(), users: [createUser()] },
      global: createGlobalTestConfig({ router }),
    }),
  tableId: 'group-users',
  column: { id: 'email', label: t('email') },
})
