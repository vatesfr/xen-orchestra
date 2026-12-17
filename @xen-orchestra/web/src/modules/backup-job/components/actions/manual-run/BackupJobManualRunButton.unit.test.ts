import BackupJobManualRunButton from '@/modules/backup-job/components/actions/manual-run/BackupJobManualRunButton.vue'
import { useBackupJobDelete } from '@/modules/backup-job/composables/use-backup-job-delete.composable.ts'
import { useEditBackupJob } from '@/modules/backup-job/composables/use-edit-backup-job.composable.ts'
import { useXoBackupJobChangeStateJob } from '@/modules/backup-job/jobs/xo-backup-job-change-state.job.ts'
import { useXoBackupJobDuplicateJob } from '@/modules/backup-job/jobs/xo-backup-job-duplicate.job.ts'
import { useXoBackupJobRunJob } from '@/modules/backup-job/jobs/xo-backup-job-run.job.ts'
import { createVmBackupJob } from '@/test/create-backup-job.ts'
import { createJobStub, toJobComposableResult } from '@/test/create-job-result.ts'
import { t } from '@/test/i18n.ts'
import { itRunsJobFromButton } from '@/test/job-button.ts'
import { mockXoScheduleCollection } from '@/test/mock-xo-schedule-collection.ts'
import VtsActionButton from '@core/components/action-button/VtsActionButton.vue'

const otherJobs = [
  createJobStub(useXoBackupJobChangeStateJob),
  createJobStub(useXoBackupJobDuplicateJob),
  createJobStub(useBackupJobDelete, result =>
    toJobComposableResult(result, 'deleteBackupJobs', 'isDeletingBackupJobs')
  ),
  createJobStub(useEditBackupJob, result => toJobComposableResult(result, 'editBackupJob', 'isEditingBackupJob')),
]

mockXoScheduleCollection()

beforeEach(() => {
  otherJobs.forEach(job => job.reset())
})

const runJob = createJobStub(useXoBackupJobRunJob)

const mountButton = itRunsJobFromButton(BackupJobManualRunButton, {
  targetProp: 'backupJob',
  createTarget: createVmBackupJob,
  job: runJob,
  offer: { label: t('action:manual-run'), icon: 'fa:play' },
})

it('is restricted when the job is restricted', () => {
  runJob.setState({ canRun: false, isRestricted: true })

  expect(mountButton().getComponent(VtsActionButton).props('restricted')).toBe(true)
})
