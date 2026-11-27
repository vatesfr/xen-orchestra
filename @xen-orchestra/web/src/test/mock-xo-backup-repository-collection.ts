import type { FrontXoBackupRepository } from '@/modules/backup-repository/remote-resources/use-xo-backup-repository-collection.ts'
import { defineCollectionMock } from '@/test/define-collection-mock.ts'

const backupRepositoryCollection = defineCollectionMock(
  () => import('@/modules/backup-repository/remote-resources/use-xo-backup-repository-collection.ts'),
  'useXoBackupRepositoryCollection',
  {
    singular: 'BackupRepository',
    plural: 'BackupRepositories',
    state: () => ({ backupRepositories: [] as FrontXoBackupRepository[], areBackupRepositoriesReady: true }),
  }
)

// Shared state of the mocked backup repository collection: a test sets the backup repositories it needs
export const backupRepositoryCollectionMock = backupRepositoryCollection.state

// Replaces the module in every test of the file: call it at the top level of the test file
export const mockXoBackupRepositoryCollection = backupRepositoryCollection.mock
