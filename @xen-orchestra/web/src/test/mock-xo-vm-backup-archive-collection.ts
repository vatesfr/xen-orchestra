import type { FrontXoVmBackupArchive } from '@/modules/vm/remote-resources/use-xo-vm-backup-archive-collection.ts'
import { defineCollectionMock } from '@/test/define-collection-mock.ts'

// It answers the same archives whatever backup repositories it is given
const vmBackupArchiveCollection = defineCollectionMock(
  () => import('@/modules/vm/remote-resources/use-xo-vm-backup-archive-collection.ts'),
  'useXoVmBackupArchiveCollection',
  {
    singular: 'BackupArchive',
    plural: 'BackupArchives',
    state: () => ({ backupArchives: [] as FrontXoVmBackupArchive[], areBackupArchivesReady: true }),
  }
)

// Shared state of the mocked VM backup archive collection: a test sets the backup archives it needs
export const vmBackupArchiveCollectionMock = vmBackupArchiveCollection.state

// Replaces the module in every test of the file: call it at the top level of the test file
export const mockXoVmBackupArchiveCollection = vmBackupArchiveCollection.mock
