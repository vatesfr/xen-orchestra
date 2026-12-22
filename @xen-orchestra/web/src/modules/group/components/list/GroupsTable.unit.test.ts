import GroupsTable from '@/modules/group/components/list/GroupsTable.vue'
import { createGroup } from '@/test/create-group.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import { mockXoAccessCollections } from '@/test/mock-xo-access-collections.ts'
import { describeColumnVisibility } from '@/test/table-column-visibility.ts'
import { mount } from '@vue/test-utils'

mockXoAccessCollections('group', 'role', 'user')

describeColumnVisibility({
  mountTable: router =>
    mount(GroupsTable, {
      props: { groups: [createGroup()] },
      global: createGlobalTestConfig({ router }),
    }),
  tableId: 'groups',
  column: { id: 'users', label: t('users') },
})
