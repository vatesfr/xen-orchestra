<template>
  <UiTitle>
    {{ t('backup-jobs') }}
    <template #action>
      <slot name="title-actions" />
    </template>
  </UiTitle>
  <div class="search-and-filters">
    <VtsQueryBuilder v-bind="searchBindings" :schema />
    <BackupJobsFilters :status-select-id :last-runs-status-select-id :last-days-status-select-id />
  </div>
  <BackupJobsBulkActions :backup-jobs="selectedBackupJobs" />

  <VtsTable :state :pagination-bindings :selection-bindings sticky="right">
    <thead>
      <tr>
        <HeadCells />
      </tr>
    </thead>
    <VtsTableBody v-slot="{ item: backupJob }" :items="paginatedBackupJobs" :get-item-id="backupJob => backupJob.id">
      <VtsRow :selected="selectedBackupJobId === backupJob.id">
        <BodyCells :item="backupJob" />
      </VtsRow>
    </VtsTableBody>
  </VtsTable>
</template>

<script setup lang="ts">
import BackupJobsBulkActions from '@/modules/backup-job/components/list/BackupJobsBulkActions.vue'
import BackupJobsFilters from '@/modules/backup-job/components/list/BackupJobsFilters.vue'
import { useXoBackupJobActions } from '@/modules/backup-job/composables/use-xo-backup-job-actions.composable.ts'
import { useXoBackupJobFilters } from '@/modules/backup-job/composables/use-xo-backup-job-filters.composable.ts'
import { useXoBackupJobLastRuns } from '@/modules/backup-job/composables/use-xo-backup-job-last-runs.composable.ts'
import { useXoBackupJobModeLabel } from '@/modules/backup-job/composables/use-xo-backup-job-mode-label.composable.ts'
import { useXoBackupJobTypeLabels } from '@/modules/backup-job/composables/use-xo-backup-job-type-labels.composable.ts'
import type { FrontAnyXoBackupJob } from '@/modules/backup-job/remote-resources/use-xo-backup-job-collection.ts'
import { getBackupJobHealthCheckStatus, isBackupJobEnabled } from '@/modules/backup-job/utils/xo-backup-job.util.ts'
import { useXoBackupLogCollection } from '@/modules/backup-log/remote-resources/use-xo-backup-log-collection.ts'
import { useXoScheduleCollection } from '@/modules/schedule/remote-resources/use-xo-schedule-collection.ts'
import { useCurrentUserPrivileges } from '@/modules/user/composables/use-current-user-privileges.composable.ts'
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
import { useTableColumnVisibility, useTableSort } from '@core/packages/table'
import { useBackupJobColumns } from '@core/tables/column-sets/backup-job-columns.ts'
import { renderLoadingCell } from '@core/tables/helpers/render-loading-cell.ts'
import { useStringSchema } from '@core/utils/query-builder/use-string-schema.ts'
import { getStatusSortValue } from '@core/utils/status-sort-value.util.ts'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { backupJobs, busy, error } = defineProps<{
  backupJobs: FrontAnyXoBackupJob[]
  busy: boolean
  error: boolean
}>()

defineSlots<{
  'title-actions'?(): any
}>()

const { t } = useI18n()

const { isAdmin } = useCurrentUserPrivileges()

const { areBackupLogsReady } = useXoBackupLogCollection()

const { schedulesByJobId } = useXoScheduleCollection()

const { items: queryFilteredBackupJobs, searchBindings } = useQueryBuilderFilter('backup-jobs', () => backupJobs)

const { filteredBackupJobs, statusSelectId, lastRunsStatusSelectId, lastDaysStatusSelectId } =
  useXoBackupJobFilters(queryFilteredBackupJobs)

const schema = useQueryBuilderSchema<FrontAnyXoBackupJob>({
  '': useStringSchema(t('any-property')),
  name: useStringSchema(t('name')),
})

const selectedBackupJobId = useRouteQuery('id')

const state = useTableState({
  busy: () => busy,
  error: () => error,
  empty: () =>
    backupJobs.length === 0
      ? t('no-backup-job-available')
      : filteredBackupJobs.value.length === 0
        ? { type: 'no-result' }
        : false,
})

const { getBackupJobTypeLabels } = useXoBackupJobTypeLabels()

const { getBackupJobModeLabel } = useXoBackupJobModeLabel()

const getEnabled = (backupJob: FrontAnyXoBackupJob) =>
  isBackupJobEnabled(schedulesByJobId.value.get(backupJob.id) ?? [])

const backupJobColumnVisibility = useTableColumnVisibility('backup-jobs')

const backupJobSort = useTableSort({
  sortBy: {
    backupJob: (backupJob: FrontAnyXoBackupJob) => backupJob.name ?? t('untitled'),
    type: (backupJob: FrontAnyXoBackupJob) => getBackupJobTypeLabels(backupJob)[0],
    mode: (backupJob: FrontAnyXoBackupJob) => getBackupJobModeLabel(backupJob),
    status: (backupJob: FrontAnyXoBackupJob) => getStatusSortValue(getEnabled(backupJob)),
    healthCheck: (backupJob: FrontAnyXoBackupJob) => getStatusSortValue(getBackupJobHealthCheckStatus(backupJob)),
  },
  defaultSort: { columnId: 'backupJob', direction: 'asc' },
  queryParam: 'backup-jobs.sort',
  columnVisibility: backupJobColumnVisibility,
})

const { pageRecords: paginatedBackupJobs, paginationBindings } = usePagination('backup-jobs', filteredBackupJobs, {
  sort: backupJobSort,
})

const {
  selectedItems: selectedBackupJobs,
  pageSelectionModel,
  isSelected,
  toggleSelection,
  selectionBindings,
} = useTableSelection({
  items: () => backupJobs,
  filteredItems: filteredBackupJobs,
  pageItems: paginatedBackupJobs,
  getItemId: backupJob => backupJob.id,
})

const { HeadCells, BodyCells } = useBackupJobColumns({
  columnVisibility: backupJobColumnVisibility,
  head: () => ({
    checkbox: r => r(pageSelectionModel),
  }),
  body: (backupJob: FrontAnyXoBackupJob) => {
    const typeLabels = computed(() => getBackupJobTypeLabels(backupJob))
    const modeLabel = computed(() => getBackupJobModeLabel(backupJob))
    const logsRoute = computed(() =>
      isAdmin.value ? { name: '/admin/backup-job/[id]/logs' as const, params: { id: backupJob.id } } : undefined
    )
    const lastRuns = useXoBackupJobLastRuns(() => backupJob)
    const healthCheckStatus = computed(() => getBackupJobHealthCheckStatus(backupJob))
    const hasMultipleSchedules = computed(() => (schedulesByJobId.value.get(backupJob.id)?.length ?? 0) > 1)

    const { changeStateAction, editAction, moreActions } = useXoBackupJobActions(() => backupJob)

    return {
      checkbox: r =>
        r({
          selected: isSelected(backupJob.id),
          onToggle: () => toggleSelection(backupJob.id),
        }),
      backupJob: r =>
        r({
          label: backupJob.name ?? t('untitled'),
          to: logsRoute.value,
          icon: 'object:backup-job',
          rightIcon: hasMultipleSchedules.value
            ? { icon: 'status:warning-circle', tooltip: t('multiple-schedules-split-in-xo5') }
            : undefined,
        }),
      type: r => r(typeLabels.value[0] ?? '', { extraCount: typeLabels.value.length - 1 }),
      mode: r => r(modeLabel.value),
      lastRuns: r => (areBackupLogsReady.value ? r(lastRuns.value) : renderLoadingCell()),
      status: r => r(getEnabled(backupJob)),
      healthCheck: r => r(healthCheckStatus.value ?? []),
      actions: r =>
        r({
          onClick: () => (selectedBackupJobId.value = backupJob.id),
          actions: [changeStateAction.value, editAction.value, ...moreActions.value],
        }),
    }
  },
  sort: backupJobSort,
})
</script>

<style scoped lang="postcss">
.search-and-filters {
  display: flex;
  flex-direction: column;
  gap: 1.6rem;

  @media (--large) {
    display: grid;
    grid-template-columns: auto 1fr auto auto auto;
    column-gap: 1.6rem;

    .vts-query-builder,
    .backup-jobs-filters {
      grid-column: 1 / -1;
    }

    .vts-query-builder {
      display: grid;
      grid-template-columns: subgrid;
    }
  }
}
</style>
