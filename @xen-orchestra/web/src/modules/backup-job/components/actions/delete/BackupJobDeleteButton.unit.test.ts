import BackupJobDeleteButton from '@/modules/backup-job/components/actions/delete/BackupJobDeleteButton.vue'
import { createVmBackupJob } from '@/test/create-backup-job.ts'
import { t } from '@/test/i18n.ts'
import { itRunsJobFromButton } from '@/test/job-button.ts'
import { backupJobDeleteMock } from '@/test/mock-backup-job-delete.ts'

itRunsJobFromButton(BackupJobDeleteButton, {
  targetProp: 'backupJob',
  createTarget: createVmBackupJob,
  job: backupJobDeleteMock,
  offer: { label: t('action:delete'), icon: 'action:delete', accent: 'danger' },
  errorMessage: 'Backup job deletion in progress…',
})
