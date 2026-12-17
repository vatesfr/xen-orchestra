import BackupJobMoreActions, {
  type BackupJobQuickAction,
} from '@/modules/backup-job/components/actions/BackupJobMoreActions.vue'
import { useBackupJobDelete } from '@/modules/backup-job/composables/use-backup-job-delete.composable.ts'
import { useXoBackupJobChangeStateJob } from '@/modules/backup-job/jobs/xo-backup-job-change-state.job.ts'
import { useXoBackupJobDuplicateJob } from '@/modules/backup-job/jobs/xo-backup-job-duplicate.job.ts'
import { useXoBackupJobRunJob } from '@/modules/backup-job/jobs/xo-backup-job-run.job.ts'
import { createVmBackupJob } from '@/test/create-backup-job.ts'
import { createJobStub, toJobComposableResult } from '@/test/create-job-result.ts'
import { createSchedule } from '@/test/create-schedule.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import { scheduleCollectionMock, mockXoScheduleCollection } from '@/test/mock-xo-schedule-collection.ts'
import type { ActionItem } from '@core/components/menu/VtsActionsMenu.vue'
import VtsActionItems from '@core/components/menu/VtsActionItems.vue'
import { mount } from '@vue/test-utils'

const changeStateJob = createJobStub(useXoBackupJobChangeStateJob)
const runJob = createJobStub(useXoBackupJobRunJob)
const duplicateJob = createJobStub(useXoBackupJobDuplicateJob)
// The composable opens the delete modals and runs the delete job, which calls the REST API
const deleteJob = createJobStub(useBackupJobDelete, result =>
  toJobComposableResult(result, 'deleteBackupJobs', 'isDeletingBackupJobs')
)

mockXoScheduleCollection()

const backupJob = createVmBackupJob()

beforeEach(() => {
  changeStateJob.reset()
  runJob.reset()
  duplicateJob.reset()
  deleteJob.reset()
  scheduleCollectionMock.reset()
})

function mountMoreActions(exclude?: Partial<Record<BackupJobQuickAction, boolean>>) {
  return mount(BackupJobMoreActions, {
    props: { backupJob, exclude },
    global: createGlobalTestConfig(),
  })
}

function findActions(wrapper: ReturnType<typeof mountMoreActions>) {
  return wrapper.getComponent(VtsActionItems).props('actions') as ActionItem[]
}

it('offers to run, duplicate and delete the backup job, apart from the actions of the side panel', () => {
  expect(findActions(mountMoreActions()).map(action => action.label)).toEqual([
    t('action:manual-run'),
    t('action:duplicate'),
    t('action:delete'),
  ])
})

it('offers every action not excluded, in the order of the backup job actions', () => {
  scheduleCollectionMock.schedules.value = [createSchedule({ jobId: backupJob.id, enabled: true })]

  expect(findActions(mountMoreActions({})).map(action => action.label)).toEqual([
    t('action:disable'),
    t('action:edit'),
    t('action:manual-run'),
    t('action:duplicate'),
    t('action:delete'),
  ])
})

it('leaves out the excluded actions', () => {
  const wrapper = mountMoreActions({ 'change-state': true, 'manual-run': true })

  expect(findActions(wrapper).map(action => action.label)).toEqual([
    t('action:edit'),
    t('action:duplicate'),
    t('action:delete'),
  ])
})

it('runs each action on click', () => {
  for (const action of findActions(mountMoreActions({ edit: true }))) {
    action.onClick?.()
  }

  expect(changeStateJob.run).toHaveBeenCalledOnce()
  expect(runJob.run).toHaveBeenCalledOnce()
  expect(duplicateJob.run).toHaveBeenCalledOnce()
  expect(deleteJob.run).toHaveBeenCalledOnce()
})
