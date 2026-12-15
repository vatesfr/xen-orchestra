import type { FrontXoBackupLog } from '@/modules/backup-log/remote-resources/use-xo-backup-log-collection.ts'
import type { FrontXoSchedule } from '@/modules/schedule/remote-resources/use-xo-schedule-collection.ts'
import { useFormSelect } from '@core/packages/form-select'
import { toComputed } from '@core/utils/to-computed.util.ts'
import { computed, type MaybeRefOrGetter } from 'vue'
import { useI18n } from 'vue-i18n'

const BACKUP_LOG_STATUSES: FrontXoBackupLog['status'][] = ['pending', 'success', 'skipped', 'interrupted', 'failure']

function matchesFilter<TValue>(selectedValues: TValue[], value: TValue) {
  return selectedValues.length === 0 || selectedValues.includes(value)
}

export function useXoBackupJobLogFilters(
  rawBackupLogs: MaybeRefOrGetter<FrontXoBackupLog[]>,
  rawSchedules: MaybeRefOrGetter<FrontXoSchedule[]>
) {
  const backupLogs = toComputed(rawBackupLogs)

  const schedules = toComputed(rawSchedules)

  const { t } = useI18n()

  const backupLogStatusLabels = computed<Record<FrontXoBackupLog['status'], string>>(() => ({
    pending: t('in-progress'),
    success: t('success'),
    skipped: t('skipped'),
    interrupted: t('interrupted'),
    failure: t('failure'),
  }))

  const { id: statusSelectId, selectedValues: selectedStatuses } = useFormSelect(BACKUP_LOG_STATUSES, {
    multiple: true,
    option: { label: status => backupLogStatusLabels.value[status] },
  })

  const { id: scheduleSelectId, selectedValues: selectedScheduleIds } = useFormSelect(schedules, {
    multiple: true,
    option: {
      label: schedule => schedule.name || t('untitled'),
      value: 'id',
    },
  })

  const filteredBackupLogs = computed(() =>
    backupLogs.value.filter(
      backupLog =>
        matchesFilter(selectedStatuses.value, backupLog.status) &&
        matchesFilter(selectedScheduleIds.value, backupLog.scheduleId)
    )
  )

  return { filteredBackupLogs, statusSelectId, scheduleSelectId }
}
