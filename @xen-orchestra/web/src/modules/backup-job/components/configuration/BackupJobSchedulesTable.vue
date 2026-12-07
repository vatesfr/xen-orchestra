<template>
  <div class="backup-job-schedules-table">
    <UiTitle>
      {{ t('schedules') }}
    </UiTitle>
    <VtsQueryBuilder v-bind="searchBindings" :schema />
    <VtsTable :state :pagination-bindings>
      <thead>
        <tr>
          <HeadCells />
        </tr>
      </thead>
      <tbody>
        <VtsRow v-for="schedule of paginatedSchedules" :key="schedule.id">
          <BodyCells :item="schedule" />
        </VtsRow>
      </tbody>
    </VtsTable>
  </div>
</template>

<script setup lang="ts">
import { useXoBackupJobLastRuns } from '@/modules/backup-job/composables/use-xo-backup-job-last-runs.composable.ts'
import type { FrontAnyXoBackupJob } from '@/modules/backup-job/remote-resources/use-xo-backup-job-collection.ts'
import { useXoBackupLogCollection } from '@/modules/backup-log/remote-resources/use-xo-backup-log-collection.ts'
import {
  type FrontXoSchedule,
  useXoScheduleCollection,
} from '@/modules/schedule/remote-resources/use-xo-schedule-collection.ts'
import { getScheduleNextRun } from '@/modules/schedule/utils/xo-schedule.util.ts'
import { useXoRoutes } from '@/shared/remote-resources/use-xo-routes.ts'
import VtsQueryBuilder from '@core/components/query-builder/VtsQueryBuilder.vue'
import VtsRow from '@core/components/table/VtsRow.vue'
import VtsTable from '@core/components/table/VtsTable.vue'
import UiTitle from '@core/components/ui/title/UiTitle.vue'
import { usePagination } from '@core/composables/pagination.composable.ts'
import { useTableState } from '@core/composables/table-state.composable.ts'
import { useQueryBuilderSchema } from '@core/packages/query-builder/schema/use-query-builder-schema.ts'
import { useQueryBuilderFilter } from '@core/packages/query-builder/use-query-builder-filter.ts'
import { useBackupJobScheduleColumns } from '@core/tables/column-sets/backup-job-schedule-columns.ts'
import { renderLoadingCell } from '@core/tables/helpers/render-loading-cell.ts'
import { useStringSchema } from '@core/utils/query-builder/use-string-schema.ts'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { backupJob } = defineProps<{
  backupJob: FrontAnyXoBackupJob
}>()

const { t } = useI18n()

const { schedulesByJobId, areSchedulesReady, hasScheduleFetchError } = useXoScheduleCollection()

const { areBackupLogsReady } = useXoBackupLogCollection()

const { buildXo5Route } = useXoRoutes()

const jobOverviewHref = computed(() => buildXo5Route('/backup/overview'))

const schedules = computed(() => schedulesByJobId.value.get(backupJob.id) ?? [])

const { items: filteredSchedules, searchBindings } = useQueryBuilderFilter<FrontXoSchedule>(
  'backup-job-schedules',
  () => schedules.value
)

const schema = useQueryBuilderSchema<FrontXoSchedule>({
  '': useStringSchema(t('any-property')),
  name: useStringSchema(t('schedule')),
})

const { pageRecords: paginatedSchedules, paginationBindings } = usePagination(
  'backup-job-schedules',
  filteredSchedules
)

const state = useTableState({
  busy: () => !areSchedulesReady.value,
  error: () => hasScheduleFetchError.value,
  empty: () =>
    schedules.value.length === 0
      ? t('no-schedule-detected')
      : filteredSchedules.value.length === 0
        ? { type: 'no-result' }
        : false,
})

const { HeadCells, BodyCells } = useBackupJobScheduleColumns({
  body: (schedule: FrontXoSchedule) => {
    const lastRuns = useXoBackupJobLastRuns(
      () => backupJob,
      () => schedule.id
    )

    return {
      schedule: r =>
        r({ label: schedule.name || t('untitled'), href: jobOverviewHref.value, icon: 'object:backup-schedule' }),
      id: r => r(schedule.id),
      status: r => r(schedule.enabled),
      cronPattern: r => r(schedule.cron),
      lastRuns: r => (areBackupLogsReady.value ? r(lastRuns.value) : renderLoadingCell()),
      nextRun: r => r(getScheduleNextRun(schedule)),
    }
  },
})
</script>

<style scoped lang="postcss">
.backup-job-schedules-table {
  display: flex;
  flex-direction: column;
  gap: 2.4rem;
}
</style>
