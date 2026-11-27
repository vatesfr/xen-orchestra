import { useBackupJobDelete } from '@/modules/backup-job/composables/use-backup-job-delete.composable.ts'
import { createJobStub, toJobComposableResult } from '@/test/create-job-result.ts'

// `useBackupJobDelete` calls the REST API and opens modals: a test of one of its callers sets its state, reset it in
// `beforeEach`
export const backupJobDeleteMock = createJobStub(useBackupJobDelete, result =>
  toJobComposableResult(result, 'deleteBackupJobs', 'isDeletingBackupJobs')
)
