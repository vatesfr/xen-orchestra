import type { FrontAnyXoBackupJob } from '@/modules/backup-job/remote-resources/use-xo-backup-job-collection.ts'
import { BACKUP_JOB_LAST_RUNS_COUNT } from '@/modules/backup-job/utils/xo-backup-job.util.ts'
import { useXoBackupLogCollection } from '@/modules/backup-log/remote-resources/use-xo-backup-log-collection.ts'
import type { FrontXoSchedule } from '@/modules/schedule/remote-resources/use-xo-schedule-collection.ts'
import { formatDateTime } from '@core/utils/time.util.ts'
import { toComputed } from '@core/utils/to-computed.util.ts'
import { computed, type MaybeRefOrGetter } from 'vue'
import { useI18n } from 'vue-i18n'

export function useXoBackupJobLastRuns(
  rawBackupJob: MaybeRefOrGetter<FrontAnyXoBackupJob>,
  rawScheduleId?: MaybeRefOrGetter<FrontXoSchedule['id'] | undefined>
) {
  const backupJob = toComputed(rawBackupJob)

  const scheduleId = toComputed(rawScheduleId)

  const { t } = useI18n()

  const { backupLogsByJobId, getLastNBackupLogsByJobId } = useXoBackupLogCollection()

  const lastBackupLogs = computed(() => {
    if (scheduleId.value === undefined) {
      return getLastNBackupLogsByJobId(backupJob.value.id)
    }

    return (backupLogsByJobId.value.get(backupJob.value.id) ?? [])
      .filter(backupLog => backupLog.scheduleId === scheduleId.value)
      .slice(0, BACKUP_JOB_LAST_RUNS_COUNT)
  })

  return computed(() =>
    lastBackupLogs.value.map((backupLog, index) => ({
      status: backupLog.status,
      tooltip: `${t('last-run-number', { n: index + 1 })}: ${formatDateTime(backupLog.end ?? backupLog.start)}, ${backupLog.status === 'pending' ? t('in-progress') : t(backupLog.status)}`,
    }))
  )
}
