<template>
  <UiTitle>
    {{ t('xo-config-backup-archives') }}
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
    <tbody>
      <VtsRow
        v-for="backupArchive of paginatedBackupArchives"
        :key="backupArchive.id"
        :selected="selectedBackupArchiveId === backupArchive.id"
      >
        <BodyCells :item="backupArchive" />
      </VtsRow>
    </tbody>
  </VtsTable>
</template>

<script setup lang="ts">
import BackupArchivesBulkActions from '@/modules/backup-archive/components/list/BackupArchivesBulkActions.vue'
import { useBackupArchiveDelete } from '@/modules/backup-archive/composables/use-backup-archive-delete.composable.ts'
import { useRestoreConfigBackupArchive } from '@/modules/backup-archive/composables/use-restore-config-backup-archive.composable.ts'
import type { FrontXoConfigBackupArchive } from '@/modules/backup-archive/remote-resources/use-xo-config-backup-archive-collection.ts'
import type { ConfigBackupArchiveFilterableData } from '@/modules/backup-archive/types/xo-backup-archive.type.ts'
import { useXoBackupJobCollection } from '@/modules/backup-job/remote-resources/use-xo-backup-job-collection.ts'
import { useXoBackupRepositoryParsedUrl } from '@/modules/backup-repository/composables/use-xo-backup-repository-parsed-url.composable.ts'
import { useXoBackupRepositoryCollection } from '@/modules/backup-repository/remote-resources/use-xo-backup-repository-collection.ts'
import { getBackupRepositoryIcon } from '@/modules/backup-repository/utils/xo-backup-repository.util.ts'
import VtsQueryBuilder from '@core/components/query-builder/VtsQueryBuilder.vue'
import VtsRow from '@core/components/table/VtsRow.vue'
import VtsTable from '@core/components/table/VtsTable.vue'
import UiTitle from '@core/components/ui/title/UiTitle.vue'
import { usePagination } from '@core/composables/pagination.composable.ts'
import { useRouteQuery } from '@core/composables/route-query.composable.ts'
import { useTableSelection } from '@core/composables/table-selection.composable.ts'
import { useTableState } from '@core/composables/table-state.composable.ts'
import { useQueryBuilderSchema } from '@core/packages/query-builder/schema/use-query-builder-schema.ts'
import { useQueryBuilderFilter } from '@core/packages/query-builder/use-query-builder-filter.ts'
import { useTableSort } from '@core/packages/table'
import { useConfigBackupArchiveColumns } from '@core/tables/column-sets/config-backup-archive-columns.ts'
import { useStringSchema } from '@core/utils/query-builder/use-string-schema.ts'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { backupArchives, busy, error } = defineProps<{
  backupArchives: FrontXoConfigBackupArchive[]
  busy: boolean
  error: boolean
}>()

const { t } = useI18n()

const selectedBackupArchiveId = useRouteQuery('id')

const { getBackupJobById } = useXoBackupJobCollection()

const { getBackupRepositoryById } = useXoBackupRepositoryCollection()

const filterableBackupArchives = computed(() =>
  backupArchives.map(backupArchive => ({
    ...backupArchive,
    backupRepositoryName: getBackupRepositoryById(backupArchive.backupRepository)?.name,
  }))
)

const { items: filteredBackupArchives, searchBindings } = useQueryBuilderFilter<ConfigBackupArchiveFilterableData>(
  'config-backup-archives',
  () => filterableBackupArchives.value
)

const schema = useQueryBuilderSchema<ConfigBackupArchiveFilterableData>({
  '': useStringSchema(t('any-property')),
  jobName: useStringSchema(t('job')),
  backupRepositoryName: useStringSchema(t('backup-repository')),
})

function getJobLabel(backupArchive: ConfigBackupArchiveFilterableData) {
  const job = getBackupJobById(backupArchive.jobId)

  return job !== undefined ? (job.name ?? t('untitled')) : (backupArchive.jobName ?? backupArchive.jobId)
}

const configBackupArchiveSort = useTableSort({
  sortBy: {
    date: (backupArchive: ConfigBackupArchiveFilterableData) => backupArchive.timestamp,
    job: (backupArchive: ConfigBackupArchiveFilterableData) => getJobLabel(backupArchive),
    backupRepository: (backupArchive: ConfigBackupArchiveFilterableData) =>
      backupArchive.backupRepositoryName ?? backupArchive.backupRepository,
  },
  defaultSort: { columnId: 'date', direction: 'desc' },
  queryParam: 'config-backup-archives.sort',
})

const { pageRecords: paginatedBackupArchives, paginationBindings } = usePagination(
  'config-backup-archives',
  filteredBackupArchives,
  { sort: configBackupArchiveSort }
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

const { HeadCells, BodyCells } = useConfigBackupArchiveColumns({
  head: () => ({
    checkbox: r => r(pageSelectionModel),
  }),
  body: (backupArchive: ConfigBackupArchiveFilterableData) => {
    const job = computed(() => getBackupJobById(backupArchive.jobId))

    const br = computed(() => getBackupRepositoryById(backupArchive.backupRepository))

    const parsedBrUrl = useXoBackupRepositoryParsedUrl(() => br.value)

    const { deleteBackupArchives, canDeleteBackupArchives, isDeletingBackupArchives, deleteBackupArchivesErrorMessage } =
      useBackupArchiveDelete(() => [backupArchive])

    const {
      restoreConfigBackupArchive,
      canRestoreConfigBackupArchive,
      isRestoringConfigBackupArchive,
      restoreConfigBackupArchiveErrorMessage,
      isRestoreConfigBackupArchiveRestricted,
    } = useRestoreConfigBackupArchive(() => backupArchive)

    return {
      checkbox: r =>
        r({
          selected: isSelected(backupArchive.id),
          onToggle: () => toggleSelection(backupArchive.id),
        }),
      date: r => r(backupArchive.timestamp),
      job: r =>
        job.value !== undefined
          ? r({
              label: job.value.name ?? t('untitled'),
              to: { name: '/admin/backup-job/[id]/logs', params: { id: job.value.id } },
              icon: 'object:backup-job',
            })
          : r({ label: backupArchive.jobName ?? backupArchive.jobId, icon: 'object:backup-job' }),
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
              onClick: () => restoreConfigBackupArchive(),
              disabled: !canRestoreConfigBackupArchive.value,
              busy: isRestoringConfigBackupArchive.value,
              hint: restoreConfigBackupArchiveErrorMessage.value,
              restricted: isRestoreConfigBackupArchiveRestricted.value,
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
  sort: configBackupArchiveSort,
})
</script>

<style scoped lang="postcss">
.filters {
  display: flex;
  flex-direction: column;
  gap: 0.8rem;
}
</style>
