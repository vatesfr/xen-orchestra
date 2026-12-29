<template>
  <div class="privilege-scope-srs-table">
    <VtsQueryBuilder v-if="visibleSrs.length > 0" v-bind="searchBindings" :schema />
    <VtsTable :state :pagination-bindings :selection-bindings="readonly ? undefined : selectionBindings">
      <thead>
        <tr>
          <HeadCells />
        </tr>
      </thead>
      <VtsTableBody v-slot="{ item: sr }" :items="paginatedSrs" :get-item-id="sr => sr.id">
        <VtsRow>
          <BodyCells :item="sr" />
        </VtsRow>
      </VtsTableBody>
    </VtsTable>
  </div>
</template>

<script lang="ts" setup>
import { useSrQueryBuilder } from '@/modules/storage-repository/composables/use-sr-query-builder.composable.ts'
import { useXoSrUtils } from '@/modules/storage-repository/composables/xo-sr-utils.composable.ts'
import {
  type FrontXoSr,
  useXoSrCollection,
} from '@/modules/storage-repository/remote-resources/use-xo-sr-collection.ts'
import { getSrPageLocation } from '@/modules/storage-repository/utils/xo-sr.util.ts'
import VtsQueryBuilder from '@core/components/query-builder/VtsQueryBuilder.vue'
import VtsRow from '@core/components/table/VtsRow.vue'
import VtsTable from '@core/components/table/VtsTable.vue'
import VtsTableBody from '@core/components/table/VtsTableBody.vue'
import { usePagination } from '@core/composables/pagination.composable.ts'
import { useTableSelection } from '@core/composables/table-selection.composable.ts'
import { useTableState } from '@core/composables/table-state.composable.ts'
import { icon } from '@core/icons'
import { useSrColumns } from '@core/tables/column-sets/sr-columns.ts'
import { SR_SCOPE_TYPE, type SrScope } from '@core/types/storage-repository.type.ts'
import { logicNot } from '@vueuse/math'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { visibleIds, readonly = false } = defineProps<{
  visibleIds?: string[]
  readonly?: boolean
}>()

const selectedIds = defineModel<string[]>('selectedIds', { default: () => [] })

const SCOPE: SrScope = { type: SR_SCOPE_TYPE.POOL }

const { t } = useI18n()

const { srs, areSrsReady, hasSrFetchError, isDefaultSr } = useXoSrCollection()

const visibleSrs = computed(() =>
  visibleIds === undefined ? srs.value : srs.value.filter(sr => visibleIds.includes(sr.id))
)

const {
  items: filteredSrs,
  searchBindings,
  schema,
} = useSrQueryBuilder('privilege-scope-srs', visibleSrs, {
  ignoreRoute: true,
})

const state = useTableState({
  busy: logicNot(areSrsReady),
  error: hasSrFetchError,
  empty: () =>
    visibleSrs.value.length === 0
      ? t('no-storage-repository-detected')
      : filteredSrs.value.length === 0
        ? { type: 'no-result' }
        : false,
})

const { pageRecords: paginatedSrs, paginationBindings } = usePagination('privilege-scope-srs', filteredSrs, {
  ignoreRoute: true,
})

const { pageSelectionModel, isSelected, toggleSelection, selectionBindings } = useTableSelection({
  items: visibleSrs,
  filteredItems: filteredSrs,
  pageItems: paginatedSrs,
  getItemId: (sr): string => sr.id,
  selectedIds,
})

function getPrimaryIcon(sr: FrontXoSr) {
  if (!isDefaultSr(sr)) {
    return undefined
  }

  return {
    icon: icon('status:primary-circle'),
    tooltip: t('default-storage-repository'),
  }
}

const { HeadCells, BodyCells } = useSrColumns({
  columns: ['checkbox', 'storageRepository', 'description', 'storageFormat', 'accessMode', 'usedSpace'],
  head: () => ({
    checkbox: r => (readonly ? r() : r(pageSelectionModel)),
  }),
  body: (sr: FrontXoSr) => {
    const rightIcon = computed(() => getPrimaryIcon(sr))

    const { srStatusIcon, getSrAccessModeLabel } = useXoSrUtils(sr, () => SCOPE)

    return {
      checkbox: r => (readonly ? r() : r({ selected: isSelected(sr.id), onToggle: () => toggleSelection(sr.id) })),
      storageRepository: r =>
        r({
          label: sr.name_label,
          to: getSrPageLocation(sr, SCOPE),
          icon: srStatusIcon.value,
          rightIcon: rightIcon.value,
        }),
      description: r => r(sr.name_description),
      storageFormat: r => r(sr.SR_type),
      accessMode: r => r(getSrAccessModeLabel(sr)),
      usedSpace: r => r(sr.physical_usage, sr.size),
    }
  },
})
</script>

<style lang="postcss" scoped>
.privilege-scope-srs-table {
  display: flex;
  flex-direction: column;
  gap: 0.8rem;
}
</style>
