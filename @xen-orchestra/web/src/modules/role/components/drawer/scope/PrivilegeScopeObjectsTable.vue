<template>
  <div class="privilege-scope-objects-table">
    <VtsQueryBuilder v-if="objects.length > 0" v-bind="searchBindings" :schema />
    <VtsTable :state :pagination-bindings :selection-bindings="readonly ? undefined : selectionBindings">
      <thead>
        <tr>
          <HeadCells />
        </tr>
      </thead>
      <VtsTableBody v-slot="{ item: object }" :items="paginatedObjects" :get-item-id="object => object.id">
        <VtsRow>
          <BodyCells :item="object" />
        </VtsRow>
      </VtsTableBody>
    </VtsTable>
  </div>
</template>

<script lang="ts" setup>
import type { PrivilegeScopeObject } from '@/modules/role/types.ts'
import VtsQueryBuilder from '@core/components/query-builder/VtsQueryBuilder.vue'
import VtsRow from '@core/components/table/VtsRow.vue'
import VtsTable from '@core/components/table/VtsTable.vue'
import VtsTableBody from '@core/components/table/VtsTableBody.vue'
import { usePagination } from '@core/composables/pagination.composable.ts'
import { useTableSelection } from '@core/composables/table-selection.composable.ts'
import { useTableState } from '@core/composables/table-state.composable.ts'
import { useQueryBuilderSchema } from '@core/packages/query-builder/schema/use-query-builder-schema.ts'
import { useQueryBuilderFilter } from '@core/packages/query-builder/use-query-builder-filter.ts'
import { usePrivilegeScopeObjectColumns } from '@core/tables/column-sets/privilege-scope-object-columns.ts'
import { useStringSchema } from '@core/utils/query-builder/use-string-schema.ts'
import { useI18n } from 'vue-i18n'

const {
  tableId,
  objects,
  isReady,
  hasError,
  emptyMessage,
  readonly = false,
} = defineProps<{
  tableId: string
  objects: PrivilegeScopeObject[]
  isReady: boolean
  hasError: boolean
  emptyMessage: string
  readonly?: boolean
}>()

const selectedIds = defineModel<string[]>('selectedIds', { default: () => [] })

const { t } = useI18n()

const { items: filteredObjects, searchBindings } = useQueryBuilderFilter(tableId, () => objects, { ignoreRoute: true })

const schema = useQueryBuilderSchema<PrivilegeScopeObject>({
  '': useStringSchema(t('any-property')),
  label: useStringSchema(t('name')),
})

const state = useTableState({
  busy: () => !isReady,
  error: () => hasError,
  empty: () =>
    objects.length === 0 ? emptyMessage : filteredObjects.value.length === 0 ? { type: 'no-result' } : false,
})

const { pageRecords: paginatedObjects, paginationBindings } = usePagination(tableId, filteredObjects, {
  ignoreRoute: true,
})

const { pageSelectionModel, isSelected, toggleSelection, selectionBindings } = useTableSelection({
  items: () => objects,
  filteredItems: filteredObjects,
  pageItems: paginatedObjects,
  getItemId: object => object.id,
  selectedIds,
})

const { HeadCells, BodyCells } = usePrivilegeScopeObjectColumns({
  columns: ['checkbox', 'object'],
  head: () => ({
    checkbox: r => (readonly ? r() : r(pageSelectionModel)),
  }),
  body: (object: PrivilegeScopeObject) => ({
    checkbox: r =>
      readonly ? r() : r({ selected: isSelected(object.id), onToggle: () => toggleSelection(object.id) }),
    object: r => r({ label: object.label, to: object.to, icon: object.icon }),
  }),
})
</script>

<style lang="postcss" scoped>
.privilege-scope-objects-table {
  display: flex;
  flex-direction: column;
  gap: 0.8rem;
}
</style>
