<template>
  <div class="backup-job-backup-targets-storage-repositories-table">
    <UiTitle>
      {{ t('storage-repositories') }}
    </UiTitle>
    <VtsQueryBuilder v-bind="searchBindings" :schema />
    <VtsTable :state :pagination-bindings>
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

<script setup lang="ts">
import { useSrWithPoolQueryBuilder } from '@/modules/storage-repository/composables/use-sr-with-pool-query-builder.composable.ts'
import { useXoSrUtils } from '@/modules/storage-repository/composables/xo-sr-utils.composable.ts'
import type { FrontXoSr } from '@/modules/storage-repository/remote-resources/use-xo-sr-collection.ts'
import { getSrPageLocation } from '@/modules/storage-repository/utils/xo-sr.util.ts'
import VtsQueryBuilder from '@core/components/query-builder/VtsQueryBuilder.vue'
import VtsRow from '@core/components/table/VtsRow.vue'
import VtsTable from '@core/components/table/VtsTable.vue'
import VtsTableBody from '@core/components/table/VtsTableBody.vue'
import UiTitle from '@core/components/ui/title/UiTitle.vue'
import { usePagination } from '@core/composables/pagination.composable.ts'
import { useTableState } from '@core/composables/table-state.composable.ts'
import { useTableSort } from '@core/packages/table'
import { useBackupJobSrColumns } from '@core/tables/column-sets/backup-job-sr-columns.ts'
import { SR_SCOPE_TYPE } from '@core/types/storage-repository.type.ts'
import { formatSizeRaw } from '@core/utils/size.util.ts'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { srs, busy, error } = defineProps<{
  srs: FrontXoSr[]
  busy: boolean
  error: boolean
}>()

const { t } = useI18n()

const {
  items: filteredSrs,
  searchBindings,
  schema,
} = useSrWithPoolQueryBuilder('backup-job-backup-target-srs', () => srs)

const srSort = useTableSort({
  sortBy: {
    storageRepository: (sr: FrontXoSr) => sr.name_label,
    usedSpace: (sr: FrontXoSr) => sr.physical_usage,
    remainingSpace: (sr: FrontXoSr) => sr.size - sr.physical_usage,
    totalCapacity: (sr: FrontXoSr) => sr.size,
  },
  defaultSort: { columnId: 'storageRepository', direction: 'asc' },
  queryParam: 'backup-job-backup-target-srs.sort',
})

const { pageRecords: paginatedSrs, paginationBindings } = usePagination('backup-job-backup-target-srs', filteredSrs, {
  sort: srSort,
})

const state = useTableState({
  busy: () => busy,
  error: () => error,
  empty: () =>
    srs.length === 0
      ? t('no-storage-repository-detected')
      : filteredSrs.value.length === 0
        ? { type: 'no-result' }
        : false,
})

const { HeadCells, BodyCells } = useBackupJobSrColumns({
  columns: ['storageRepository', 'usedSpace', 'remainingSpace', 'totalCapacity'],
  body: (sr: FrontXoSr) => {
    const { srStatusIcon } = useXoSrUtils(sr)

    const usedSpace = computed(() => formatSizeRaw(sr.physical_usage, 2))

    const remainingSpace = computed(() => formatSizeRaw(sr.size - sr.physical_usage, 2))

    const totalCapacity = computed(() => formatSizeRaw(sr.size, 2))

    return {
      storageRepository: r =>
        r({
          label: sr.name_label,
          to: getSrPageLocation(sr, { type: SR_SCOPE_TYPE.POOL }),
          icon: srStatusIcon.value,
        }),
      usedSpace: r => r(usedSpace.value.value, usedSpace.value.prefix),
      remainingSpace: r => r(remainingSpace.value.value, remainingSpace.value.prefix),
      totalCapacity: r => r(totalCapacity.value.value, totalCapacity.value.prefix),
    }
  },
  sort: srSort,
})
</script>

<style scoped lang="postcss">
.backup-job-backup-targets-storage-repositories-table {
  display: flex;
  flex-direction: column;
  gap: 2.4rem;
}
</style>
