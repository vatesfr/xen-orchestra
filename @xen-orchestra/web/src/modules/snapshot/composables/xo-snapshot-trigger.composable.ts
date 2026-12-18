import { useXoBackupJobCollection } from '@/modules/backup-job/remote-resources/use-xo-backup-job-collection.ts'
import {
  type FrontXoSchedule,
  useXoScheduleCollection,
} from '@/modules/schedule/remote-resources/use-xo-schedule-collection.ts'
import type { FrontXoVmSnapshot } from '@/modules/snapshot/components/remote-resources/use-xo-vm-snapshot-collection.ts'
import { useCurrentUserPrivileges } from '@/modules/user/composables/use-current-user-privileges.composable.ts'
import { icon } from '@core/icons'
import { useI18n } from 'vue-i18n'

export function useSnapshotTrigger() {
  const { t } = useI18n()

  const { getScheduleById } = useXoScheduleCollection()
  const { getBackupJobById } = useXoBackupJobCollection()
  const { isAdmin } = useCurrentUserPrivileges()

  function getSnapshotTrigger(snapshot: FrontXoVmSnapshot) {
    const scheduleId = snapshot.other?.['xo:backup:schedule'] as FrontXoSchedule['id']

    if (!scheduleId) {
      return { label: t('manual') }
    }

    const schedule = getScheduleById(scheduleId)

    const backupJob = getBackupJobById(schedule?.jobId)

    const to =
      backupJob !== undefined && isAdmin.value
        ? { name: '/admin/backup-job/[id]/logs' as const, params: { id: backupJob.id } }
        : undefined

    return {
      label: schedule?.name || t('unnamed'),
      to,
      icon: icon('object:backup-schedule'),
      suffix: backupJob?.name,
    }
  }

  return { getSnapshotTrigger }
}
