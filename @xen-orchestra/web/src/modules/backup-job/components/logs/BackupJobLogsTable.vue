<template>
  <div class="backup-job-logs-table">
    <UiTitle>
      {{ t('logs') }}
    </UiTitle>
    <div class="search-and-filters">
      <VtsQueryBuilder v-bind="searchBindings" :schema />
      <BackupJobLogsFilters :status-select-id :schedule-select-id />
    </div>
    <VtsTable :state :pagination-bindings sticky="right">
      <thead>
        <tr>
          <HeadCells />
        </tr>
      </thead>
      <VtsTableBody v-slot="{ item: log }" :items="paginatedBackupLogs" :get-item-id="log => log.id">
        <VtsRow :selected="selectedBackupLogId === log.id">
          <BodyCells :item="log" />
        </VtsRow>
      </VtsTableBody>
    </VtsTable>
  </div>
</template>

<script setup lang="ts">
import BackupJobLogsFilters from '@/modules/backup-job/components/logs/BackupJobLogsFilters.vue'
import { useXoBackupJobLogFilters } from '@/modules/backup-job/composables/use-xo-backup-job-log-filters.composable.ts'
import type { FrontAnyXoBackupJob } from '@/modules/backup-job/remote-resources/use-xo-backup-job-collection.ts'
import { useXoBackupLogsUtils } from '@/modules/backup-log/composables/use-xo-backup-log-utils.composable.ts'
import {
  type FrontXoBackupLog,
  useXoBackupLogCollection,
} from '@/modules/backup-log/remote-resources/use-xo-backup-log-collection.ts'
import { useXoScheduleCollection } from '@/modules/schedule/remote-resources/use-xo-schedule-collection.ts'
import VtsQueryBuilder from '@core/components/query-builder/VtsQueryBuilder.vue'
import VtsRow from '@core/components/table/VtsRow.vue'
import VtsTable from '@core/components/table/VtsTable.vue'
import VtsTableBody from '@core/components/table/VtsTableBody.vue'
import UiTitle from '@core/components/ui/title/UiTitle.vue'
import { usePagination } from '@core/composables/pagination.composable.ts'
import { useRouteQuery } from '@core/composables/route-query.composable.ts'
import { useTableState } from '@core/composables/table-state.composable.ts'
import { useQueryBuilderSchema } from '@core/packages/query-builder/schema/use-query-builder-schema.ts'
import { useQueryBuilderFilter } from '@core/packages/query-builder/use-query-builder-filter.ts'
import { useTableSort } from '@core/packages/table'
import { useBackupJobLogColumns } from '@core/tables/column-sets/backup-job-log-columns.ts'
import { useStringSchema } from '@core/utils/query-builder/use-string-schema.ts'
import { getStatusSortValue } from '@core/utils/status-sort-value.util.ts'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { backupJob } = defineProps<{
  backupJob: FrontAnyXoBackupJob
}>()

const { t } = useI18n()

const { backupLogsByJobId, areBackupLogsReady, hasBackupLogFetchError } = useXoBackupLogCollection()

const { schedulesByJobId } = useXoScheduleCollection()

const selectedBackupLogId = useRouteQuery('id')

const { getBackupLogDate, getBackupLogDuration, getTransferSize, findTransferTaskSize } = useXoBackupLogsUtils()

const backupLogs = computed(() => backupLogsByJobId.value.get(backupJob.id) ?? [])

const { items: queryFilteredBackupLogs, searchBindings } = useQueryBuilderFilter<FrontXoBackupLog>(
  'backup-job-logs',
  () => backupLogs.value
)

const schema = useQueryBuilderSchema<FrontXoBackupLog>({
  '': useStringSchema(t('any-property')),
  status: useStringSchema(t('status'), {
    success: t('success'),
    skipped: t('skipped'),
    interrupted: t('interrupted'),
    failure: t('failure'),
    pending: t('in-progress'),
  }),
})

const { filteredBackupLogs, statusSelectId, scheduleSelectId } = useXoBackupJobLogFilters(
  queryFilteredBackupLogs,
  () => schedulesByJobId.value.get(backupJob.id) ?? []
)

const backupJobLogSort = useTableSort({
  sortBy: {
    startDate: (log: FrontXoBackupLog) => log.start,
    endDate: (log: FrontXoBackupLog) => log.end,
    duration: (log: FrontXoBackupLog) => (log.end !== undefined ? log.end - log.start : undefined),
    status: (log: FrontXoBackupLog) => getStatusSortValue(log.status),
    transferSize: (log: FrontXoBackupLog) => findTransferTaskSize(log.tasks),
  },
  defaultSort: { columnId: 'startDate', direction: 'desc' },
  queryParam: 'backup-job-logs.sort',
})

const { pageRecords: paginatedBackupLogs, paginationBindings } = usePagination('backup-job-logs', filteredBackupLogs, {
  sort: backupJobLogSort,
})

const state = useTableState({
  busy: () => !areBackupLogsReady.value,
  error: () => hasBackupLogFetchError.value,
  empty: () =>
    backupLogs.value.length === 0
      ? t('no-backup-run-available')
      : filteredBackupLogs.value.length === 0
        ? { type: 'no-result' }
        : false,
})

const { HeadCells, BodyCells } = useBackupJobLogColumns({
  columns: ['startDate', 'endDate', 'duration', 'status', 'transferSize', 'selectItem'],
  body: (log: FrontXoBackupLog) => {
    const transferSize = computed(() => getTransferSize(log))

    return {
      startDate: r =>
        r({
          label: getBackupLogDate(log.start),
          to: { name: '/admin/backup-log/[id]/general', params: { id: log.id } },
          icon: 'object:backup-run',
        }),
      endDate: r => r(log.end),
      duration: r => r(getBackupLogDuration(log.start, log.end) ?? ''),
      status: r => r(log.status),
      transferSize: r => r(transferSize.value?.value, transferSize.value?.prefix),
      selectItem: r => r(() => (selectedBackupLogId.value = log.id)),
    }
  },
  sort: backupJobLogSort,
})
</script>

<style scoped lang="postcss">
.backup-job-logs-table {
  display: flex;
  flex-direction: column;
  gap: 2.4rem;
}

.search-and-filters {
  display: flex;
  flex-direction: column;
  gap: 1.6rem;

  @media (--large) {
    display: grid;
    grid-template-columns: auto 1fr auto auto auto;
    column-gap: 1.6rem;

    .vts-query-builder,
    .backup-job-logs-filters {
      grid-column: 1 / -1;
    }

    .vts-query-builder {
      display: grid;
      grid-template-columns: subgrid;
    }
  }
}
</style>
