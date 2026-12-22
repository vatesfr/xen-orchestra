<template>
  <AssignmentsTableLayout
    :title="t('users')"
    :can-add="canAddUsers"
    :is-adding="isAddingUsers"
    :can-detach="canDetachSelectedUsers"
    :is-detaching="isDetachingSelectedUsers"
    :detach-error-message="detachSelectedUsersErrorMessage"
    @add="addUsersUnselected()"
    @detach="detachSelectedUsers({ detached: true, onSuccess: selectionBindings.onClearSelection })"
  >
    <template #filter>
      <VtsQueryBuilder v-if="users.length > 0" v-bind="searchBindings" :schema />
    </template>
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
  </AssignmentsTableLayout>
</template>

<script lang="ts" setup>
import { useRoleUsersAdd } from '@/modules/role/composables/use-role-users-add.composable.ts'
import type { RoleUser } from '@/modules/role/composables/use-xo-role-users.composable.ts'
import { useXoRoleUsersRemoveJob } from '@/modules/role/jobs/xo-role-users-remove.job.ts'
import type { FrontXoRole } from '@/modules/role/remote-resources/use-xo-role-collection.ts'
import {
  type FilterableUser,
  useUserQueryBuilder,
} from '@/modules/user/composables/use-user-query-builder.composable.ts'
import { getUserDisplayName } from '@/modules/user/utils/xo-user.util.ts'
import AssignmentsTableLayout from '@/shared/components/AssignmentsTableLayout.vue'
import VtsQueryBuilder from '@core/components/query-builder/VtsQueryBuilder.vue'
import VtsRow from '@core/components/table/VtsRow.vue'
import VtsTable from '@core/components/table/VtsTable.vue'
import VtsTableBody from '@core/components/table/VtsTableBody.vue'
import { usePagination } from '@core/composables/pagination.composable.ts'
import { useRouteQuery } from '@core/composables/route-query.composable.ts'
import { useTableSelection } from '@core/composables/table-selection.composable.ts'
import { useTableState } from '@core/composables/table-state.composable.ts'
import { useTableColumnVisibility } from '@core/packages/table'
import { useUserColumns } from '@core/tables/column-sets/user-columns.ts'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { role, users, busy, error } = defineProps<{
  role: FrontXoRole
  users: RoleUser[]
  busy?: boolean
  error?: boolean
}>()

const { t } = useI18n()

const selectedUserId = useRouteQuery('id')

const { addUsers, canAddUsers, isAddingUsers } = useRoleUsersAdd(() => role)

const { items: filteredUsers, searchBindings, schema } = useUserQueryBuilder('role-users', () => users)

const { pageRecords: paginatedUsers, paginationBindings } = usePagination('role-users', filteredUsers)

const state = useTableState({
  busy: () => busy,
  error: () => error,
  empty: () =>
    users.length === 0 ? t('no-user-attached') : filteredUsers.value.length === 0 ? { type: 'no-result' } : false,
})

const { selectedIds, pageSelectionModel, isSelected, toggleSelection, selectionBindings } = useTableSelection({
  items: () => users.filter(user => user.isDirect),
  filteredItems: () => filteredUsers.value.filter(user => user.isDirect),
  pageItems: () => paginatedUsers.value.filter(user => user.isDirect),
  getItemId: user => user.id,
})

async function addUsersUnselected() {
  const addedUsers = await addUsers()

  addedUsers.forEach(user => toggleSelection(user.id, false))
}

const hasNoDirectUserOnPage = computed(() => paginatedUsers.value.every(user => !user.isDirect))

const selectedUsers = computed(() => users.filter(user => selectedIds.value.includes(user.id)))

const {
  run: detachSelectedUsers,
  canRun: canDetachSelectedUsers,
  isRunning: isDetachingSelectedUsers,
  errorMessage: detachSelectedUsersErrorMessage,
} = useXoRoleUsersRemoveJob(() => [role], selectedUsers)

const userColumnVisibility = useTableColumnVisibility('role-users')

const { HeadCells, BodyCells } = useUserColumns({
  exclude: ['providers'],
  columnVisibility: userColumnVisibility,
  head: () => ({
    checkbox: r => r(pageSelectionModel, { disabled: hasNoDirectUserOnPage.value }),
  }),
  body: (user: FilterableUser<RoleUser>) => {
    const {
      run: detachUser,
      canRun: canDetachUser,
      isRunning: isDetachingUser,
      errorMessage: detachUserErrorMessage,
    } = useXoRoleUsersRemoveJob(
      () => [role],
      () => [user]
    )

    return {
      checkbox: r =>
        user.isDirect ? r({ selected: isSelected(user.id), onToggle: () => toggleSelection(user.id) }) : r(),
      username: r => r(getUserDisplayName(user), { to: { name: '/admin/user/[id]/general', params: { id: user.id } } }),
      firstName: r => r(user.firstname),
      lastName: r => r(user.lastname),
      email: r => r(user.email),
      actions: r =>
        r({
          onClick: () => (selectedUserId.value = user.id),
          actions: [
            {
              label: t('action:detach'),
              icon: 'action:detach',
              onClick: () => detachUser({ detached: true, onSuccess: () => toggleSelection(user.id, false) }),
              disabled: !canDetachUser.value,
              busy: isDetachingUser.value,
              hint: detachUserErrorMessage.value,
            },
          ],
        }),
    }
  },
})
</script>
