import BackupJobHeaderActions from '@/modules/backup-job/components/actions/BackupJobHeaderActions.vue'
import { useBackupJobDelete } from '@/modules/backup-job/composables/use-backup-job-delete.composable.ts'
import { useEditBackupJob } from '@/modules/backup-job/composables/use-edit-backup-job.composable.ts'
import { useXoBackupJobChangeStateJob } from '@/modules/backup-job/jobs/xo-backup-job-change-state.job.ts'
import { useXoBackupJobDuplicateJob } from '@/modules/backup-job/jobs/xo-backup-job-duplicate.job.ts'
import { useXoBackupJobRunJob } from '@/modules/backup-job/jobs/xo-backup-job-run.job.ts'
import { createVmBackupJob } from '@/test/create-backup-job.ts'
import { createJobStub, toJobComposableResult } from '@/test/create-job-result.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { findHeadBarActionLabels, findMenuEntries, openMoreActions } from '@/test/head-bar-actions.ts'
import { t } from '@/test/i18n.ts'
import { collapseOnOverflowMock, mockCollapseOnOverflow } from '@/test/mock-collapse-on-overflow.ts'
import { mockXoScheduleCollection, scheduleCollectionMock } from '@/test/mock-xo-schedule-collection.ts'
import { mount } from '@vue/test-utils'

const { collapsedCount } = collapseOnOverflowMock

const jobs = [
  createJobStub(useXoBackupJobChangeStateJob),
  createJobStub(useXoBackupJobRunJob),
  createJobStub(useXoBackupJobDuplicateJob),
  createJobStub(useBackupJobDelete, result => toJobComposableResult(result, 'deleteBackupJobs', 'isDeletingBackupJobs')),
  createJobStub(useEditBackupJob, result => toJobComposableResult(result, 'editBackupJob', 'isEditingBackupJob')),
]

mockXoScheduleCollection()

mockCollapseOnOverflow()

beforeEach(() => {
  jobs.forEach(job => job.reset())
  scheduleCollectionMock.reset()
  collapseOnOverflowMock.reset()
})

function findMenuActions(wrapper: ReturnType<typeof mountActions>) {
  return findMenuEntries(wrapper).filter(entry => entry !== '')
}

function mountActions() {
  return mount(BackupJobHeaderActions, { props: { backupJob: createVmBackupJob() }, global: createGlobalTestConfig() })
}

it('shows the change of state, the edition and the manual run in the header, the other actions in the menu', async () => {
  const wrapper = mountActions()

  await openMoreActions(wrapper)

  expect(findHeadBarActionLabels(wrapper)).toEqual([t('action:enable'), t('action:edit'), t('action:manual-run')])
  expect(findMenuActions(wrapper)).toEqual([t('action:duplicate'), t('action:delete')])
})

it('moves the last quick actions into the menu when they do not fit', async () => {
  collapsedCount.value = 2

  const wrapper = mountActions()

  await openMoreActions(wrapper)

  expect(findHeadBarActionLabels(wrapper)).toEqual([t('action:enable')])
  expect(findMenuActions(wrapper)).toEqual([
    t('action:edit'),
    t('action:manual-run'),
    t('action:duplicate'),
    t('action:delete'),
  ])
})
