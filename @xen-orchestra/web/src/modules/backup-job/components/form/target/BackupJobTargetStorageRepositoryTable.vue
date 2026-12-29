<template>
  <div class="backup-job-target-storage-repository-table">
    <VtsQueryBuilder :schema v-bind="searchBindings" />

    <VtsTable :pagination-bindings :selection-bindings :state>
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

    <UiInfo v-if="errorMessage !== undefined" accent="danger" wrap>{{ errorMessage }}</UiInfo>
  </div>
</template>

<script lang="ts" setup>
import { useBackupJobIdSelection } from '@/modules/backup-job/composables/use-backup-job-id-selection.composable.ts'
import { useSrWithPoolQueryBuilder } from '@/modules/storage-repository/composables/use-sr-with-pool-query-builder.composable.ts'
import { useXoSrUtils } from '@/modules/storage-repository/composables/xo-sr-utils.composable.ts'
import type { FrontXoSr } from '@/modules/storage-repository/remote-resources/use-xo-sr-collection.ts'
import { getSrPageLocation } from '@/modules/storage-repository/utils/xo-sr.util.ts'
import { formatErrorMessage } from '@/shared/utils/form-error-message.util.ts'
import type { InputWrapperMessage } from '@core/components/input-wrapper/VtsInputWrapper.vue'
import VtsQueryBuilder from '@core/components/query-builder/VtsQueryBuilder.vue'
import VtsRow from '@core/components/table/VtsRow.vue'
import VtsTable from '@core/components/table/VtsTable.vue'
import VtsTableBody from '@core/components/table/VtsTableBody.vue'
import UiInfo from '@core/components/ui/info/UiInfo.vue'
import { usePagination } from '@core/composables/pagination.composable.ts'
import { useTableState } from '@core/composables/table-state.composable.ts'
import { useSrColumns } from '@core/tables/column-sets/sr-columns.ts'
import { SR_SCOPE_TYPE } from '@core/types/storage-repository.type.ts'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { srs, busy, error } = defineProps<{
  srs: FrontXoSr[]
  busy: boolean
  error?: InputWrapperMessage
}>()

const selectedIds = defineModel<FrontXoSr['id'][]>({ required: true })

const { t } = useI18n()

const {
  items: displayedSrs,
  searchBindings,
  schema,
} = useSrWithPoolQueryBuilder('backup-job-target-srs', () => srs, { ignoreRoute: true })

const { pageRecords: paginatedSrs, paginationBindings } = usePagination('backup-job-target-srs', displayedSrs, {
  ignoreRoute: true,
})

const { isSelected, toggleSelection, pageSelectionModel, selectionBindings } = useBackupJobIdSelection(
  selectedIds,
  () => srs,
  displayedSrs,
  paginatedSrs
)

const state = useTableState({
  busy: () => busy,
  empty: () =>
    srs.length === 0
      ? t('no-storage-repository-detected')
      : displayedSrs.value.length === 0
        ? { type: 'no-result' }
        : false,
})

const errorMessage = computed(() => formatErrorMessage(error))

const { HeadCells, BodyCells } = useSrColumns({
  columns: ['checkbox', 'storageRepository', 'storageFormat', 'usedSpace'],
  head: () => ({
    checkbox: r => r(pageSelectionModel),
  }),
  body: (sr: FrontXoSr) => {
    const { srStatusIcon } = useXoSrUtils(sr)

    return {
      checkbox: r => r({ selected: isSelected(sr.id), onToggle: () => toggleSelection(sr.id) }),
      storageRepository: r =>
        r({
          label: sr.name_label,
          to: getSrPageLocation(sr, { type: SR_SCOPE_TYPE.POOL }),
          icon: srStatusIcon.value,
        }),
      storageFormat: r => r(sr.SR_type),
      usedSpace: r => r(sr.physical_usage, sr.size),
    }
  },
})
</script>

<style lang="postcss" scoped>
.backup-job-target-storage-repository-table {
  display: flex;
  flex-direction: column;
  gap: 1.6rem;
}
</style>
