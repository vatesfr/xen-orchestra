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
    <tbody>
      <VtsRow
        v-for="backupJob of paginatedBackupJobs"
        :key="backupJob.id"
        :selected="selectedBackupJobId === backupJob.id"
      >
        <BodyCells :item="backupJob" />
      </VtsRow>
    </tbody>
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
import { useXoRoutes } from '@/shared/remote-resources/use-xo-routes.ts'
import VtsQueryBuilder from '@core/components/query-builder/VtsQueryBuilder.vue'
import VtsRow from '@core/components/table/VtsRow.vue'
import VtsTable from '@core/components/table/VtsTable.vue'
import UiTitle from '@core/components/ui/title/UiTitle.vue'
import { usePagination } from '@core/composables/pagination.composable.ts'
import { useRouteQuery } from '@core/composables/route-query.composable.ts'
import { useStatusLabel } from '@core/composables/status-label.composable.ts'
import { useTableSelection } from '@core/composables/table-selection.composable.ts'
import { useTableState } from '@core/composables/table-state.composable.ts'
import { useQueryBuilderSchema } from '@core/packages/query-builder/schema/use-query-builder-schema.ts'
import { useQueryBuilderFilter } from '@core/packages/query-builder/use-query-builder-filter.ts'
import { useBackupJobColumns } from '@core/tables/column-sets/backup-job-columns.ts'
import { renderLoadingCell } from '@core/tables/helpers/render-loading-cell.ts'
import { compareFirstStrings, compareStrings } from '@core/utils/compare-strings.util.ts'
import { useStringSchema } from '@core/utils/query-builder/use-string-schema.ts'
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

const { buildXo5Route } = useXoRoutes()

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

const {
  selectedItems: selectedBackupJobs,
  pageSelectionModel,
  isSelected,
  toggleSelection,
  selectionBindings,
} = useTableSelection({
  items: () => backupJobs,
  filteredItems: filteredBackupJobs,
  pageItems: () => getPaginatedBackupJobs(),
  getItemId: backupJob => backupJob.id,
})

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

const jobOverviewHref = computed(() => buildXo5Route('/backup/overview'))

const { getBackupJobTypeLabels } = useXoBackupJobTypeLabels()

const { getBackupJobModeLabel } = useXoBackupJobModeLabel()

const { getStatusLabel, compareStatuses } = useStatusLabel()

const getEnabled = (backupJob: FrontAnyXoBackupJob) =>
  isBackupJobEnabled(schedulesByJobId.value.get(backupJob.id) ?? [])

// Same value as the "Health check" cell, a metadata job having none
function getHealthCheckLabel(backupJob: FrontAnyXoBackupJob) {
  const status = getBackupJobHealthCheckStatus(backupJob)

  return status === undefined ? '' : getStatusLabel(status)
}

// Computed once per backup job, so that a sort doesn't resolve the job targets on each comparison
const typeLabelsByBackupJob = computed(
  () => new Map(filteredBackupJobs.value.map(backupJob => [backupJob, getBackupJobTypeLabels(backupJob)]))
)

const getTypeLabels = (backupJob: FrontAnyXoBackupJob) => typeLabelsByBackupJob.value.get(backupJob) ?? []

const { HeadCells, BodyCells, sortItems } = useBackupJobColumns({
  id: 'backup-jobs',
  head: () => ({
    checkbox: r => r(pageSelectionModel),
  }),
  body: (backupJob: FrontAnyXoBackupJob) => {
    const typeLabels = computed(() => getBackupJobTypeLabels(backupJob))
    const modeLabel = computed(() => getBackupJobModeLabel(backupJob))
    const lastRuns = useXoBackupJobLastRuns(() => backupJob)
    const healthCheckStatus = computed(() => getBackupJobHealthCheckStatus(backupJob))
    const hasMultipleSchedules = computed(() => (schedulesByJobId.value.get(backupJob.id)?.length ?? 0) > 1)

    const { isEnabled, moreActions, deleteAction } = useXoBackupJobActions(() => backupJob)

    return {
      checkbox: r =>
        r({
          selected: isSelected(backupJob.id),
          onToggle: () => toggleSelection(backupJob.id),
        }),
      backupJob: r =>
        r({
          label: backupJob.name ?? t('untitled'),
          href: jobOverviewHref.value,
          icon: 'object:backup-job',
          rightIcon: hasMultipleSchedules.value
            ? { icon: 'status:warning-circle', tooltip: t('multiple-schedules-split-in-xo5') }
            : undefined,
        }),
      type: r => r(typeLabels.value[0] ?? '', { extraCount: typeLabels.value.length - 1 }),
      mode: r => r(modeLabel.value),
      lastRuns: r => (areBackupLogsReady.value ? r(lastRuns.value) : renderLoadingCell()),
      status: r => r(isEnabled.value),
      healthCheck: r => r(healthCheckStatus.value ?? []),
      actions: r =>
        r({
          onClick: () => (selectedBackupJobId.value = backupJob.id),
          actions: [...moreActions.value, deleteAction.value],
        }),
    }
  },
  sort: {
    backupJob: (backupJob1, backupJob2) =>
      compareStrings(backupJob1.name ?? t('untitled'), backupJob2.name ?? t('untitled')),
    type: (backupJob1, backupJob2) => compareFirstStrings(getTypeLabels(backupJob1), getTypeLabels(backupJob2)),
    mode: (backupJob1, backupJob2) =>
      compareStrings(getBackupJobModeLabel(backupJob1), getBackupJobModeLabel(backupJob2)),
    status: (backupJob1, backupJob2) => compareStatuses(getEnabled(backupJob1), getEnabled(backupJob2)),
    healthCheck: (backupJob1, backupJob2) =>
      compareStrings(getHealthCheckLabel(backupJob1), getHealthCheckLabel(backupJob2)),
  },
  initialSort: { id: 'backupJob', direction: 'asc' },
})

const sortedBackupJobs = computed(() => sortItems(filteredBackupJobs.value))

const { pageRecords: paginatedBackupJobs, paginationBindings } = usePagination('backup-jobs', sortedBackupJobs)

// A function declaration, so that the selection, needed by the columns, can use the page rows sorted by these columns
function getPaginatedBackupJobs(): FrontAnyXoBackupJob[] {
  return paginatedBackupJobs.value
}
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
