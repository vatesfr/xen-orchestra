import BackupArchivesBulkActions from '@/modules/backup-archive/components/list/BackupArchivesBulkActions.vue'
import { useBackupArchiveDelete } from '@/modules/backup-archive/composables/use-backup-archive-delete.composable.ts'
import type { FrontXoBackupArchive } from '@/modules/backup-archive/types/xo-backup-archive.type.ts'
import { createJobStub, toJobComposableResult } from '@/test/create-job-result.ts'
import { createVmBackupArchive } from '@/test/create-vm-backup-archive.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import type { ActionItem } from '@core/components/menu/VtsActionsMenu.vue'
import VtsTableBulkActions from '@core/components/table/VtsTableBulkActions.vue'
import { mount } from '@vue/test-utils'

const deleteJob = createJobStub(useBackupArchiveDelete, result =>
  toJobComposableResult(result, 'deleteBackupArchives', 'isDeletingBackupArchives')
)

beforeEach(() => {
  deleteJob.reset()
})

function findDeleteAction(backupArchives: FrontXoBackupArchive[] = [createVmBackupArchive()]) {
  const wrapper = mount(BackupArchivesBulkActions, {
    props: { backupArchives },
    global: createGlobalTestConfig(),
  })

  const [deleteAction] = wrapper.getComponent(VtsTableBulkActions).props('actions') as ActionItem[]

  return deleteAction
}

it('offers to delete the selected backup archives', () => {
  expect(findDeleteAction()).toMatchObject({ label: t('action:delete'), accent: 'danger' })
})

it('explains that no backup archive is selected rather than the job error', () => {
  deleteJob.setState({ canRun: false, errorMessage: 'No backup archive to delete' })

  expect(findDeleteAction([])).toMatchObject({ disabled: true, hint: t('no-backup-archive-selected') })
})

it('explains why the delete cannot run', () => {
  deleteJob.setState({ canRun: false, errorMessage: t('job:backup-archive-delete:in-progress') })

  expect(findDeleteAction()).toMatchObject({ disabled: true, hint: t('job:backup-archive-delete:in-progress') })
})

it('deletes on click', () => {
  findDeleteAction().onClick?.()

  expect(deleteJob.run).toHaveBeenCalledOnce()
})

it('shows the delete as busy while it runs', () => {
  deleteJob.setState({ isRunning: true })

  expect(findDeleteAction().busy).toBe(true)
})
