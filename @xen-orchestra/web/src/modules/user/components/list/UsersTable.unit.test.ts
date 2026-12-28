import UsersTable from '@/modules/user/components/list/UsersTable.vue'
import type { FrontXoUser } from '@/modules/user/remote-resources/use-xo-user-collection.ts'
import { createUser } from '@/test/create-user.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import { mockXoAccessCollections } from '@/test/mock-xo-access-collections.ts'
import { describeColumnVisibility } from '@/test/table-column-visibility.ts'
import { mount } from '@vue/test-utils'

mockXoAccessCollections('group', 'role', 'user')

describeColumnVisibility({
  mountTable: router =>
    mount(UsersTable, {
      props: {
        users: [
          createUser({ id: 'user-1' as FrontXoUser['id'], username: 'alice', email: 'support@example.com' }),
          createUser({ id: 'user-2' as FrontXoUser['id'], username: 'bob', email: 'admin@example.com' }),
        ],
      },
      global: createGlobalTestConfig({ router }),
    }),
  tableId: 'users',
  column: { id: 'email', label: t('email') },
  sort: { rowLabel: t('username'), whileShown: ['bob', 'alice'], onceHidden: ['alice', 'bob'] },
})
