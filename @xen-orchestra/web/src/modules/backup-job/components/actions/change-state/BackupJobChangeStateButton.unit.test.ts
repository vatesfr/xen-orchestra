import BackupJobChangeStateButton from '@/modules/backup-job/components/actions/change-state/BackupJobChangeStateButton.vue'
import { useBackupJobDelete } from '@/modules/backup-job/composables/use-backup-job-delete.composable.ts'
import { useEditBackupJob } from '@/modules/backup-job/composables/use-edit-backup-job.composable.ts'
import { useXoBackupJobChangeStateJob } from '@/modules/backup-job/jobs/xo-backup-job-change-state.job.ts'
import { useXoBackupJobDuplicateJob } from '@/modules/backup-job/jobs/xo-backup-job-duplicate.job.ts'
import { useXoBackupJobRunJob } from '@/modules/backup-job/jobs/xo-backup-job-run.job.ts'
import { createVmBackupJob } from '@/test/create-backup-job.ts'
import { createJobStub, toJobComposableResult } from '@/test/create-job-result.ts'
import { createSchedule } from '@/test/create-schedule.ts'
import { t } from '@/test/i18n.ts'
import { itRunsJobFromButton } from '@/test/job-button.ts'
import { mockXoScheduleCollection, scheduleCollectionMock } from '@/test/mock-xo-schedule-collection.ts'
import VtsActionButton from '@core/components/action-button/VtsActionButton.vue'

const otherJobs = [
  createJobStub(useXoBackupJobRunJob),
  createJobStub(useXoBackupJobDuplicateJob),
  createJobStub(useBackupJobDelete, result =>
    toJobComposableResult(result, 'deleteBackupJobs', 'isDeletingBackupJobs')
  ),
  createJobStub(useEditBackupJob, result => toJobComposableResult(result, 'editBackupJob', 'isEditingBackupJob')),
]

mockXoScheduleCollection()

beforeEach(() => {
  otherJobs.forEach(job => job.reset())
  scheduleCollectionMock.reset()
})

const changeStateJob = createJobStub(useXoBackupJobChangeStateJob)

const mountButton = itRunsJobFromButton(BackupJobChangeStateButton, {
  targetProp: 'backupJob',
  createTarget: createVmBackupJob,
  job: changeStateJob,
  offer: { label: t('action:enable'), icon: 'status:success-circle' },
})

it('offers to disable an enabled backup job', () => {
  const backupJob = createVmBackupJob()

  scheduleCollectionMock.schedules.value = [createSchedule({ jobId: backupJob.id, enabled: true })]

  expect(mountButton(backupJob).text()).toBe(t('action:disable'))
})

it('reserves the room of both its labels, so that it keeps its width when the state changes', () => {
  const button = mountButton().getComponent(VtsActionButton)

  expect(button.props('reservedLabels')).toEqual([t('action:enable'), t('action:disable')])
})

it('is restricted when the job is restricted', () => {
  changeStateJob.setState({ canRun: false, isRestricted: true })

  expect(mountButton().getComponent(VtsActionButton).props('restricted')).toBe(true)
})
