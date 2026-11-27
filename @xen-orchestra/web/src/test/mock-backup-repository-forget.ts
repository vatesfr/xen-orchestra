import { useBackupRepositoryForget } from '@/modules/backup-repository/composables/use-backup-repository-forget.composable.ts'
import { createJobStub, toJobComposableResult } from '@/test/create-job-result.ts'

// `useBackupRepositoryForget` calls the REST API and opens SSE subscriptions: a test of one of its callers sets its
// state, reset it in `beforeEach`
export const backupRepositoryForgetMock = createJobStub(useBackupRepositoryForget, result =>
  toJobComposableResult(result, 'forgetBackupRepositories', 'isForgettingBackupRepositories')
)
