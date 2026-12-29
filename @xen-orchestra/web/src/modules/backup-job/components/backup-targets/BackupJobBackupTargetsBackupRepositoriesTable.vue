<template>
  <div class="backup-job-backup-targets-backup-repositories-table">
    <UiTitle>
      {{ t('backup-repositories') }}
    </UiTitle>
    <VtsQueryBuilder v-bind="searchBindings" :schema />
    <VtsTable :state :pagination-bindings>
      <thead>
        <tr>
          <HeadCells />
        </tr>
      </thead>
      <VtsTableBody v-slot="{ item: br }" :items="paginatedBrs" :get-item-id="br => br.id">
        <VtsRow>
          <BodyCells :item="br" />
        </VtsRow>
      </VtsTableBody>
    </VtsTable>
  </div>
</template>

<script setup lang="ts">
import { useBackupRepositoryQueryBuilder } from '@/modules/backup-repository/composables/use-backup-repository-query-builder.composable.ts'
import { useXoBackupRepositoryParsedUrl } from '@/modules/backup-repository/composables/use-xo-backup-repository-parsed-url.composable.ts'
import type { FrontXoBackupRepository } from '@/modules/backup-repository/remote-resources/use-xo-backup-repository-collection.ts'
import { getBackupRepositoryIcon } from '@/modules/backup-repository/utils/xo-backup-repository.util.ts'
import VtsQueryBuilder from '@core/components/query-builder/VtsQueryBuilder.vue'
import VtsRow from '@core/components/table/VtsRow.vue'
import VtsTable from '@core/components/table/VtsTable.vue'
import VtsTableBody from '@core/components/table/VtsTableBody.vue'
import UiTitle from '@core/components/ui/title/UiTitle.vue'
import { usePagination } from '@core/composables/pagination.composable.ts'
import { useTableState } from '@core/composables/table-state.composable.ts'
import { useTableSort } from '@core/packages/table'
import { useBackupJobBackupRepositoryColumns } from '@core/tables/column-sets/backup-job-backup-repository-columns.ts'
import { formatSizeRaw } from '@core/utils/size.util.ts'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { brs, busy, error } = defineProps<{
  brs: FrontXoBackupRepository[]
  busy: boolean
  error: boolean
}>()

const { t } = useI18n()

const {
  items: filteredBrs,
  searchBindings,
  schema,
} = useBackupRepositoryQueryBuilder('backup-job-backup-target-brs', () => brs)

const backupRepositorySort = useTableSort({
  sortBy: {
    backupRepository: (br: FrontXoBackupRepository) => br.name,
    usedSpace: (br: FrontXoBackupRepository) => br.used,
    remainingSpace: (br: FrontXoBackupRepository) => br.available,
    totalCapacity: (br: FrontXoBackupRepository) => br.size,
  },
  defaultSort: { columnId: 'backupRepository', direction: 'asc' },
  queryParam: 'backup-job-backup-target-brs.sort',
})

const { pageRecords: paginatedBrs, paginationBindings } = usePagination('backup-job-backup-target-brs', filteredBrs, {
  sort: backupRepositorySort,
})

const state = useTableState({
  busy: () => busy,
  error: () => error,
  empty: () =>
    brs.length === 0
      ? t('no-backup-repository-detected')
      : filteredBrs.value.length === 0
        ? { type: 'no-result' }
        : false,
})

const { HeadCells, BodyCells } = useBackupJobBackupRepositoryColumns({
  columns: ['backupRepository', 'usedSpace', 'remainingSpace', 'totalCapacity'],
  body: (br: FrontXoBackupRepository) => {
    const parsedBrUrl = useXoBackupRepositoryParsedUrl(() => br)

    const usedSpace = computed(() => formatSizeRaw(br.used ?? undefined, 2))

    const remainingSpace = computed(() => formatSizeRaw(br.available ?? undefined, 2))

    const totalCapacity = computed(() => formatSizeRaw(br.size ?? undefined, 2))

    return {
      backupRepository: r =>
        r({
          label: br.name,
          to: { name: '/admin/backup-repository/[id]/general', params: { id: br.id } },
          icon: getBackupRepositoryIcon(br, parsedBrUrl.value?.type),
        }),
      usedSpace: r => r(usedSpace.value?.value, usedSpace.value?.prefix),
      remainingSpace: r => r(remainingSpace.value?.value, remainingSpace.value?.prefix),
      totalCapacity: r => r(totalCapacity.value?.value, totalCapacity.value?.prefix),
    }
  },
  sort: backupRepositorySort,
})
</script>

<style scoped lang="postcss">
.backup-job-backup-targets-backup-repositories-table {
  display: flex;
  flex-direction: column;
  gap: 2.4rem;
}
</style>
