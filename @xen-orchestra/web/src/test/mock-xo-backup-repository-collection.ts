import type { FrontXoBackupRepository } from '@/modules/backup-repository/remote-resources/use-xo-backup-repository-collection.ts'
import { defineCollectionMock } from '@/test/define-collection-mock.ts'

export const { state: backupRepositoryCollectionMock, mock: mockXoBackupRepositoryCollection } = defineCollectionMock(
  () => import('@/modules/backup-repository/remote-resources/use-xo-backup-repository-collection.ts'),
  'useXoBackupRepositoryCollection',
  {
    singular: 'BackupRepository',
    plural: 'BackupRepositories',
    state: () => ({ backupRepositories: [] as FrontXoBackupRepository[], areBackupRepositoriesReady: true }),
  }
)
