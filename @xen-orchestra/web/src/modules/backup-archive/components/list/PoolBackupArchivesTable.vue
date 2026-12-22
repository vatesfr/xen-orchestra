<template>
  <UiTitle>
    {{ t('pool-metadata-backup-archives') }}
  </UiTitle>
  <div class="filters">
    <VtsQueryBuilder v-bind="searchBindings" :schema />
    <BackupArchivesBulkActions :backup-archives="selectedBackupArchives" />
  </div>

  <VtsTable :state :pagination-bindings :selection-bindings sticky="right">
    <thead>
      <tr>
        <HeadCells />
      </tr>
    </thead>
    <VtsTableBody
      v-slot="{ item: backupArchive }"
      :items="paginatedBackupArchives"
      :get-item-id="backupArchive => backupArchive.id"
    >
      <VtsRow :selected="selectedBackupArchiveId === backupArchive.id">
        <BodyCells :item="backupArchive" />
      </VtsRow>
    </VtsTableBody>
  </VtsTable>
</template>

<script setup lang="ts">
import BackupArchivesBulkActions from '@/modules/backup-archive/components/list/BackupArchivesBulkActions.vue'
import { useBackupArchiveDelete } from '@/modules/backup-archive/composables/use-backup-archive-delete.composable.ts'
import { useRestorePoolBackupArchive } from '@/modules/backup-archive/composables/use-restore-pool-backup-archive.composable.ts'
import type { FrontXoPoolBackupArchive } from '@/modules/backup-archive/remote-resources/use-xo-pool-backup-archive-collection.ts'
import type { PoolBackupArchiveFilterableData } from '@/modules/backup-archive/types/xo-backup-archive.type.ts'
import { useXoBackupRepositoryParsedUrl } from '@/modules/backup-repository/composables/use-xo-backup-repository-parsed-url.composable.ts'
import { useXoBackupRepositoryCollection } from '@/modules/backup-repository/remote-resources/use-xo-backup-repository-collection.ts'
import { getBackupRepositoryIcon } from '@/modules/backup-repository/utils/xo-backup-repository.util.ts'
import { type FrontXoPool, useXoPoolCollection } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import VtsQueryBuilder from '@core/components/query-builder/VtsQueryBuilder.vue'
import VtsRow from '@core/components/table/VtsRow.vue'
import VtsTable from '@core/components/table/VtsTable.vue'
import VtsTableBody from '@core/components/table/VtsTableBody.vue'
import UiTitle from '@core/components/ui/title/UiTitle.vue'
import { usePagination } from '@core/composables/pagination.composable.ts'
import { useRouteQuery } from '@core/composables/route-query.composable.ts'
import { useTableSelection } from '@core/composables/table-selection.composable.ts'
import { useTableState } from '@core/composables/table-state.composable.ts'
import { useQueryBuilderSchema } from '@core/packages/query-builder/schema/use-query-builder-schema.ts'
import { useQueryBuilderFilter } from '@core/packages/query-builder/use-query-builder-filter.ts'
import { useTableSort } from '@core/packages/table'
import { usePoolBackupArchiveColumns } from '@core/tables/column-sets/pool-backup-archive-columns.ts'
import { useStringSchema } from '@core/utils/query-builder/use-string-schema.ts'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { backupArchives, busy, error } = defineProps<{
  backupArchives: FrontXoPoolBackupArchive[]
  busy: boolean
  error: boolean
}>()

const { t } = useI18n()

const selectedBackupArchiveId = useRouteQuery('id')

const { getPoolById } = useXoPoolCollection()

const { getBackupRepositoryById } = useXoBackupRepositoryCollection()

const filterableBackupArchives = computed(() =>
  backupArchives.map(backupArchive => ({
    ...backupArchive,
    poolName: backupArchive.pool.name_label,
    backupRepositoryName: getBackupRepositoryById(backupArchive.backupRepository)?.name,
  }))
)

const { items: filteredBackupArchives, searchBindings } = useQueryBuilderFilter<PoolBackupArchiveFilterableData>(
  'pool-backup-archives',
  () => filterableBackupArchives.value
)

const schema = useQueryBuilderSchema<PoolBackupArchiveFilterableData>({
  '': useStringSchema(t('any-property')),
  poolName: useStringSchema(t('pool')),
  backupRepositoryName: useStringSchema(t('backup-repository')),
})

const poolBackupArchiveSort = useTableSort({
  sortBy: {
    date: (backupArchive: PoolBackupArchiveFilterableData) => backupArchive.timestamp,
    pool: (backupArchive: PoolBackupArchiveFilterableData) =>
      getPoolById(backupArchive.pool.uuid as FrontXoPool['id'])?.name_label ?? backupArchive.poolName,
    backupRepository: (backupArchive: PoolBackupArchiveFilterableData) =>
      backupArchive.backupRepositoryName ?? backupArchive.backupRepository,
  },
  defaultSort: { columnId: 'date', direction: 'desc' },
  queryParam: 'pool-backup-archives.sort',
})

const { pageRecords: paginatedBackupArchives, paginationBindings } = usePagination(
  'pool-backup-archives',
  filteredBackupArchives,
  { sort: poolBackupArchiveSort }
)

const {
  selectedItems: selectedBackupArchives,
  pageSelectionModel,
  isSelected,
  toggleSelection,
  selectionBindings,
} = useTableSelection({
  items: () => filterableBackupArchives.value,
  filteredItems: filteredBackupArchives,
  pageItems: paginatedBackupArchives,
  getItemId: backupArchive => backupArchive.id,
})

const state = useTableState({
  busy: () => busy,
  error: () => error,
  empty: () =>
    backupArchives.length === 0
      ? t('no-backup-archive-available')
      : filteredBackupArchives.value.length === 0
        ? { type: 'no-result' }
        : false,
})

const { HeadCells, BodyCells } = usePoolBackupArchiveColumns({
  head: () => ({
    checkbox: r => r(pageSelectionModel),
  }),
  body: (backupArchive: PoolBackupArchiveFilterableData) => {
    const pool = computed(() => getPoolById(backupArchive.pool.uuid as FrontXoPool['id']))

    const br = computed(() => getBackupRepositoryById(backupArchive.backupRepository))

    const parsedBrUrl = useXoBackupRepositoryParsedUrl(() => br.value)

    const {
      deleteBackupArchives,
      canDeleteBackupArchives,
      isDeletingBackupArchives,
      deleteBackupArchivesErrorMessage,
    } = useBackupArchiveDelete(() => [backupArchive])

    const {
      restorePoolBackupArchive,
      canRestorePoolBackupArchive,
      isRestoringPoolBackupArchive,
      restorePoolBackupArchiveErrorMessage,
      isRestorePoolBackupArchiveRestricted,
    } = useRestorePoolBackupArchive(() => backupArchive)

    return {
      checkbox: r =>
        r({
          selected: isSelected(backupArchive.id),
          onToggle: () => toggleSelection(backupArchive.id),
        }),
      date: r => r(backupArchive.timestamp),
      pool: r =>
        pool.value !== undefined
          ? r({
              label: pool.value.name_label,
              to: { name: '/pool/[id]/dashboard', params: { id: pool.value.id } },
              icon: 'object:pool',
            })
          : r({ label: backupArchive.poolName, icon: 'object:pool' }),
      backupRepository: r =>
        br.value !== undefined
          ? r({
              label: br.value.name,
              to: { name: '/admin/backup-repository/[id]/general', params: { id: br.value.id } },
              icon: getBackupRepositoryIcon(br.value, parsedBrUrl.value?.type),
            })
          : r({ label: backupArchive.backupRepository }),
      actions: r =>
        r({
          onClick: () => (selectedBackupArchiveId.value = backupArchive.id),
          actions: [
            {
              label: t('action:restore'),
              icon: 'fa:satellite',
              onClick: () => restorePoolBackupArchive(),
              disabled: !canRestorePoolBackupArchive.value,
              busy: isRestoringPoolBackupArchive.value,
              hint: restorePoolBackupArchiveErrorMessage.value,
              restricted: isRestorePoolBackupArchiveRestricted.value,
            },
            {
              label: t('action:delete'),
              icon: 'action:delete',
              onClick: () => deleteBackupArchives(),
              disabled: !canDeleteBackupArchives.value,
              busy: isDeletingBackupArchives.value,
              hint: deleteBackupArchivesErrorMessage.value,
              accent: 'danger',
            },
          ],
        }),
    }
  },
  sort: poolBackupArchiveSort,
})
</script>

<style scoped lang="postcss">
.filters {
  display: flex;
  flex-direction: column;
  gap: 0.8rem;
}
</style>
