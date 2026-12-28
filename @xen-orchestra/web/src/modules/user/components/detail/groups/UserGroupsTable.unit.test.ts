import UserGroupsTable from '@/modules/user/components/detail/groups/UserGroupsTable.vue'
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
    mount(UserGroupsTable, {
      props: { user: createUser(), groups: [createGroup()] },
      global: createGlobalTestConfig({ router }),
    }),
  tableId: 'user-groups',
  column: { id: 'users', label: t('users') },
})
