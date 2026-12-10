<template>
  <UiTitle>
    {{ t('xo-config-backup-archives') }}
  </UiTitle>
  <VtsQueryBuilder v-bind="searchBindings" :schema />

  <VtsTable :state :pagination-bindings sticky="right">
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
import type { FrontXoConfigBackupArchive } from '@/modules/backup-archive/remote-resources/use-xo-config-backup-archive-collection.ts'
import type { ConfigBackupArchiveFilterableData } from '@/modules/backup-archive/types/xo-backup-archive.type.ts'
import { useXoBackupJobCollection } from '@/modules/backup-job/remote-resources/use-xo-backup-job-collection.ts'
import { useXoBackupRepositoryParsedUrl } from '@/modules/backup-repository/composables/use-xo-backup-repository-parsed-url.composable.ts'
import { useXoBackupRepositoryCollection } from '@/modules/backup-repository/remote-resources/use-xo-backup-repository-collection.ts'
import { getBackupRepositoryIcon } from '@/modules/backup-repository/utils/xo-backup-repository.util.ts'
import { useXoRoutes } from '@/shared/remote-resources/use-xo-routes.ts'
import VtsQueryBuilder from '@core/components/query-builder/VtsQueryBuilder.vue'
import VtsRow from '@core/components/table/VtsRow.vue'
import VtsTable from '@core/components/table/VtsTable.vue'
import UiTitle from '@core/components/ui/title/UiTitle.vue'
import { usePagination } from '@core/composables/pagination.composable.ts'
import { useRouteQuery } from '@core/composables/route-query.composable.ts'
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

const { buildXo5Route } = useXoRoutes()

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
  body: (backupArchive: ConfigBackupArchiveFilterableData) => {
    const job = computed(() => getBackupJobById(backupArchive.jobId))

    const br = computed(() => getBackupRepositoryById(backupArchive.backupRepository))

    const parsedBrUrl = useXoBackupRepositoryParsedUrl(() => br.value)

    return {
      date: r => r(backupArchive.timestamp),
      job: r =>
        job.value !== undefined
          ? r({
              label: job.value.name ?? t('untitled'),
              href: buildXo5Route(`/backup/${job.value.id}/edit`),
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
      selectItem: r => r(() => (selectedBackupArchiveId.value = backupArchive.id)),
    }
  },
  sort: configBackupArchiveSort,
})
</script>
