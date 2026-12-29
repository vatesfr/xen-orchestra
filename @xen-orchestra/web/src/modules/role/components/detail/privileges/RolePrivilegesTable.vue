<template>
  <div class="role-privileges-table">
    <UiTitle>
      {{ t('privileges') }}
    </UiTitle>
    <VtsQueryBuilder v-if="privileges.length > 0" v-bind="searchBindings" :schema />
    <VtsTable :state :pagination-bindings sticky="right">
      <thead>
        <tr>
          <HeadCells />
        </tr>
      </thead>
      <VtsTableBody v-slot="{ item: privilege }" :items="paginatedPrivileges" :get-item-id="privilege => privilege.id">
        <VtsRow :selected="selectedPrivilegeId === privilege.id">
          <BodyCells :item="privilege" />
        </VtsRow>
      </VtsTableBody>
    </VtsTable>
  </div>
</template>

<script lang="ts" setup>
import { usePrivilegeAppliedToCount } from '@/modules/role/composables/use-privilege-applied-to-count.composable.ts'
import { usePrivilegeQueryBuilder } from '@/modules/role/composables/use-privilege-query-builder.composable.ts'
import { usePrivilegeScopeTypeLabels } from '@/modules/role/composables/use-privilege-scope-type-labels.composable.ts'
import type { FrontXoPrivilege } from '@/modules/role/remote-resources/use-xo-role-privileges-collection.ts'
import { getPrivilegeScopeType } from '@/modules/role/utils/privilege-scope.util.ts'
import { EFFECT_ACCENTS } from '@/modules/role/utils/xo-privilege.util.ts'
import VtsQueryBuilder from '@core/components/query-builder/VtsQueryBuilder.vue'
import VtsRow from '@core/components/table/VtsRow.vue'
import VtsTable from '@core/components/table/VtsTable.vue'
import VtsTableBody from '@core/components/table/VtsTableBody.vue'
import UiTitle from '@core/components/ui/title/UiTitle.vue'
import { usePagination } from '@core/composables/pagination.composable.ts'
import { useRouteQuery } from '@core/composables/route-query.composable.ts'
import { useTableState } from '@core/composables/table-state.composable.ts'
import { usePrivilegeColumns } from '@core/tables/column-sets/privilege-columns.ts'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { privileges, busy, error } = defineProps<{
  privileges: FrontXoPrivilege[]
  busy?: boolean
  error?: boolean
}>()

const { t } = useI18n()

const selectedPrivilegeId = useRouteQuery('id')

const {
  items: filteredPrivileges,
  searchBindings,
  schema,
} = usePrivilegeQueryBuilder('role-privileges', () => privileges)

const state = useTableState({
  busy: () => busy,
  error: () => error,
  empty: () =>
    privileges.length === 0
      ? t('no-privilege-attached')
      : filteredPrivileges.value.length === 0
        ? { type: 'no-result' }
        : false,
})

const { pageRecords: paginatedPrivileges, paginationBindings } = usePagination('role-privileges', filteredPrivileges)

const scopeTypeLabels = usePrivilegeScopeTypeLabels()

const privilegeNumberById = computed(
  () => new Map(privileges.map((privilege, index) => [privilege.id, String(index + 1)]))
)

const { HeadCells, BodyCells } = usePrivilegeColumns({
  columns: ['index', 'resource', 'scope', 'appliedTo', 'action', 'effect', 'selectItem'],
  body: (privilege: FrontXoPrivilege) => {
    const appliedToCount = usePrivilegeAppliedToCount(privilege)

    return {
      index: r =>
        r({
          label: privilegeNumberById.value.get(privilege.id) ?? '',
          to: { name: '/admin/privilege/[id]/general', params: { id: privilege.id } },
        }),
      resource: r => r(privilege.resource),
      scope: r => r(scopeTypeLabels[getPrivilegeScopeType(privilege.resource, privilege.selector)]),
      appliedTo: r => r(appliedToCount.value),
      action: r => r(privilege.action),
      effect: r => r(t(privilege.effect), EFFECT_ACCENTS[privilege.effect]),
      selectItem: r => r(() => (selectedPrivilegeId.value = privilege.id)),
    }
  },
})
</script>

<style lang="postcss" scoped>
.role-privileges-table {
  display: flex;
  flex-direction: column;
  gap: 2.4rem;
}
</style>
