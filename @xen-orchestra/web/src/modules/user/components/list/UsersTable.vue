<template>
  <UiTitle>
    {{ t('users') }}
    <template #action>
      <slot name="title-actions" />
    </template>
  </UiTitle>
  <UiQuerySearchBar v-bind="searchBindings" />
  <VtsTableBulkActions :actions="bulkActions" />

  <VtsTable :state :pagination-bindings :selection-bindings sticky="right">
    <thead>
      <tr>
        <HeadCells />
      </tr>
    </thead>
    <VtsTableBody v-slot="{ item: user }" :items="paginatedUsers" :get-item-id="user => user.id">
      <VtsRow :selected="selectedUserId === user.id">
        <BodyCells :item="user" />
      </VtsRow>
    </VtsTableBody>
  </VtsTable>
</template>

<script setup lang="ts">
import { useUserDelete } from '@/modules/user/composables/use-user-delete.composable.ts'
import type { FrontXoUser } from '@/modules/user/remote-resources/use-xo-user-collection.ts'
import { getUserDisplayName, getUserProvidersLabel } from '@/modules/user/utils/xo-user.util.ts'
import type { ActionItem } from '@core/components/menu/VtsActionsMenu.vue'
import VtsTableBulkActions from '@core/components/table/VtsTableBulkActions.vue'
import UiQuerySearchBar from '@core/components/ui/query-search-bar/UiQuerySearchBar.vue'
import { useRouteQuery } from '@core/composables/route-query.composable.ts'
import { useSearchFilter } from '@core/composables/search-filter.composable.ts'
import { useTableSelection } from '@core/composables/table-selection.composable.ts'
import { useTableState } from '@core/composables/table-state.composable.ts'
import { useTableColumnVisibility, useTableSort } from '@core/packages/table'
import VtsRow from '@xen-orchestra/web-core/components/table/VtsRow.vue'
import VtsTable from '@xen-orchestra/web-core/components/table/VtsTable.vue'
import VtsTableBody from '@xen-orchestra/web-core/components/table/VtsTableBody.vue'
import UiTitle from '@xen-orchestra/web-core/components/ui/title/UiTitle.vue'
import { usePagination } from '@xen-orchestra/web-core/composables/pagination.composable.ts'
import { useUserColumns } from '@xen-orchestra/web-core/tables/column-sets/user-columns.ts'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { users } = defineProps<{
  users: FrontXoUser[]
}>()

defineSlots<{
  'title-actions'(): any
}>()

const { t } = useI18n()

const { items: filteredUsers, searchBindings } = useSearchFilter(() => users)

const selectedUserId = useRouteQuery('id')

const state = useTableState({
  empty: () =>
    users.length === 0 ? t('no-user-detected') : filteredUsers.value.length === 0 ? { type: 'no-result' } : false,
})

const userColumnVisibility = useTableColumnVisibility('users')

const userSort = useTableSort({
  sortBy: {
    username: (user: FrontXoUser) => user.name,
    email: (user: FrontXoUser) => user.email,
    providers: (user: FrontXoUser) => getUserProvidersLabel(user, t('local')),
  },
  queryParam: 'users.sort',
  columnVisibility: userColumnVisibility,
})

const { pageRecords: paginatedUsers, paginationBindings } = usePagination('users', filteredUsers, { sort: userSort })

const { selectedIds, pageSelectionModel, isSelected, toggleSelection, selectionBindings } = useTableSelection({
  items: () => users,
  filteredItems: filteredUsers,
  pageItems: paginatedUsers,
  getItemId: user => user.id,
})

const selectedUsers = computed(() => users.filter(user => selectedIds.value.includes(user.id)))

const {
  deleteUsers: deleteSelectedUsers,
  canDeleteUsers: canDeleteSelectedUsers,
  isDeletingUsers: isDeletingSelectedUsers,
  deleteUsersErrorMessage: deleteSelectedUsersErrorMessage,
} = useUserDelete(selectedUsers)

const bulkActions = computed<ActionItem[]>(() => [
  {
    label: t('action:delete'),
    icon: 'action:delete',
    accent: 'danger',
    onClick: () => deleteSelectedUsers(),
    disabled: !canDeleteSelectedUsers.value,
    busy: isDeletingSelectedUsers.value,
    hint: deleteSelectedUsersErrorMessage.value,
  },
])

const { HeadCells, BodyCells } = useUserColumns({
  columnVisibility: userColumnVisibility,
  head: () => ({
    checkbox: r => r(pageSelectionModel),
  }),
  body: (user: FrontXoUser) => {
    const { deleteUsers, canDeleteUsers, isDeletingUsers, deleteUsersErrorMessage } = useUserDelete(() => [user])

    return {
      checkbox: r => r({ selected: isSelected(user.id), onToggle: () => toggleSelection(user.id) }),
      username: r => r(getUserDisplayName(user), { to: { name: '/admin/user/[id]/general', params: { id: user.id } } }),
      firstName: r => r(user.firstname ?? ''),
      lastName: r => r(user.lastname ?? ''),
      email: r => r(user.email),
      providers: r => r(getUserProvidersLabel(user, t('local'))),
      actions: r =>
        r({
          onClick: () => (selectedUserId.value = user.id),
          actions: [
            {
              label: t('action:delete'),
              icon: 'action:delete',
              accent: 'danger',
              onClick: () => deleteUsers(),
              disabled: !canDeleteUsers.value,
              busy: isDeletingUsers.value,
              hint: deleteUsersErrorMessage.value,
            },
          ],
        }),
    }
  },
  sort: userSort,
})
</script>
