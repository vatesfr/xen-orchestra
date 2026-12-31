import BackupJobEditButton from '@/modules/backup-job/components/actions/edit/BackupJobEditButton.vue'
import { useEditBackupJob } from '@/modules/backup-job/composables/use-edit-backup-job.composable.ts'
import { createVmBackupJob } from '@/test/create-backup-job.ts'
import { createJobStub, toJobComposableResult } from '@/test/create-job-result.ts'
import { t } from '@/test/i18n.ts'
import { itRunsJobFromButton } from '@/test/job-button.ts'
import VtsActionButton from '@core/components/action-button/VtsActionButton.vue'

// The composable runs the edit job, which calls the REST API
const editJob = createJobStub(useEditBackupJob, result =>
  toJobComposableResult(result, 'editBackupJob', 'isEditingBackupJob')
)

const mountButton = itRunsJobFromButton(BackupJobEditButton, {
  targetProp: 'backupJob',
  createTarget: createVmBackupJob,
  job: editJob,
  offer: { label: t('action:edit'), icon: 'action:edit' },
  // The composable edits a single backup job
  toJobTarget: backupJob => backupJob,
})

it('is restricted when the edition is restricted', () => {
  editJob.setState({ canRun: false, isRestricted: true })

  expect(mountButton().getComponent(VtsActionButton).props('restricted')).toBe(true)
})
