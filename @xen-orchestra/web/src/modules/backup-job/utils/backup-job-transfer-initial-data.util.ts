import type { BackupJobTransferFormData } from '@/modules/backup-job/form/use-backup-job-transfer-form.ts'
import type {
  FrontXoMirrorBackupJob,
  FrontXoVmBackupJob,
} from '@/modules/backup-job/remote-resources/use-xo-backup-job-collection.ts'
import { createTransferFormData } from '@/modules/backup-job/utils/backup-job-form-default-data.util.ts'
import { parseRunSelection } from '@/modules/backup-job/utils/backup-job-run-expression.util.ts'
import { type RawBackupJobSettings, toNumber } from '@/modules/backup-job/utils/backup-job-settings.util.ts'

function getKeyBackup(
  fullInterval: unknown
): Pick<BackupJobTransferFormData, 'keyBackup' | 'keyBackupMonthDays' | 'keyBackupWeekDays' | 'keyBackupHours'> {
  if (fullInterval === 1) {
    return { keyBackup: 'always', keyBackupMonthDays: [], keyBackupWeekDays: [], keyBackupHours: [] }
  }

  if (typeof fullInterval !== 'string') {
    return { keyBackup: 'never', keyBackupMonthDays: [], keyBackupWeekDays: [], keyBackupHours: [] }
  }

  const { monthDays, weekDays, hours } = parseRunSelection(fullInterval)

  return { keyBackup: 'dynamic', keyBackupMonthDays: monthDays, keyBackupWeekDays: weekDays, keyBackupHours: hours }
}

export function getBackupJobTransferInitialData(
  backupJob: FrontXoVmBackupJob | FrontXoMirrorBackupJob,
  general: RawBackupJobSettings,
  schedule: RawBackupJobSettings
): BackupJobTransferFormData {
  const transfer = createTransferFormData()
  const maxExportRate = toNumber(general.maxExportRate)

  transfer.concurrency = toNumber(general.concurrency) ?? transfer.concurrency
  transfer.maxExportRate = maxExportRate === undefined ? undefined : maxExportRate / 1024 ** 2

  if (backupJob.type === 'mirrorBackup') {
    return transfer
  }

  const synchronizedSnapshot = general.synchronizedSnapshot

  transfer.compression = backupJob.compression ?? transfer.compression
  transfer.offlineBackup = general.offlineBackup === true
  transfer.snapshotMode =
    general.checkpointSnapshot === true ? 'with-memory' : general.offlineSnapshot === true ? 'offline' : 'default'
  transfer.snapshotSync =
    synchronizedSnapshot === true ? 'all' : typeof synchronizedSnapshot === 'string' ? 'smart' : 'none'
  transfer.snapshotSyncTag = typeof synchronizedSnapshot === 'string' ? synchronizedSnapshot : undefined
  transfer.snapshotRetention = toNumber(schedule.snapshotRetention) ?? 0

  if (backupJob.mode === 'delta') {
    transfer.preferNbd = general.preferNbd === true
    transfer.nbdConcurrency = toNumber(general.nbdConcurrency) ?? transfer.nbdConcurrency
    Object.assign(transfer, getKeyBackup(schedule.fullInterval))
  }

  return transfer
}
