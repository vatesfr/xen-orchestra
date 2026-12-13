<template>
  <UiTitle>
    {{ t('pool-metadata-backup-archives') }}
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
import type { FrontXoPoolBackupArchive } from '@/modules/backup-archive/remote-resources/use-xo-pool-backup-archive-collection.ts'
import type { PoolBackupArchiveFilterableData } from '@/modules/backup-archive/types/xo-backup-archive.type.ts'
import { useXoBackupRepositoryParsedUrl } from '@/modules/backup-repository/composables/use-xo-backup-repository-parsed-url.composable.ts'
import { useXoBackupRepositoryCollection } from '@/modules/backup-repository/remote-resources/use-xo-backup-repository-collection.ts'
import { getBackupRepositoryIcon } from '@/modules/backup-repository/utils/xo-backup-repository.util.ts'
import { type FrontXoPool, useXoPoolCollection } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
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
  body: (backupArchive: PoolBackupArchiveFilterableData) => {
    const pool = computed(() => getPoolById(backupArchive.pool.uuid as FrontXoPool['id']))

    const br = computed(() => getBackupRepositoryById(backupArchive.backupRepository))

    const parsedBrUrl = useXoBackupRepositoryParsedUrl(() => br.value)

    return {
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
      selectItem: r => r(() => (selectedBackupArchiveId.value = backupArchive.id)),
    }
  },
  sort: poolBackupArchiveSort,
})
</script>
