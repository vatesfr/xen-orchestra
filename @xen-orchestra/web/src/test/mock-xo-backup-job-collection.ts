import type { FrontAnyXoBackupJob } from '@/modules/backup-job/remote-resources/use-xo-backup-job-collection.ts'
import { defineCollectionMock } from '@/test/define-collection-mock.ts'

const backupJobCollection = defineCollectionMock(
  () => import('@/modules/backup-job/remote-resources/use-xo-backup-job-collection.ts'),
  'useXoBackupJobCollection',
  { singular: 'BackupJob', plural: 'BackupJobs', state: () => ({ backupJobs: [] as FrontAnyXoBackupJob[] }) }
)

// Shared state of the mocked backup job collection: a test sets the backup jobs it needs
export const backupJobCollectionMock = backupJobCollection.state

// Replaces the module in every test of the file: call it at the top level of the test file
export const mockXoBackupJobCollection = backupJobCollection.mock
