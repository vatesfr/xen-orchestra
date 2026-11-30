import type { FrontXoVmBackupArchive } from '@/modules/vm/remote-resources/use-xo-vm-backup-archive-collection.ts'
import { defineCollectionMock } from '@/test/define-collection-mock.ts'

// It answers the same archives whatever backup repositories it is given
export const { state: vmBackupArchiveCollectionMock, mock: mockXoVmBackupArchiveCollection } = defineCollectionMock(
  () => import('@/modules/vm/remote-resources/use-xo-vm-backup-archive-collection.ts'),
  'useXoVmBackupArchiveCollection',
  {
    singular: 'BackupArchive',
    plural: 'BackupArchives',
    state: () => ({ backupArchives: [] as FrontXoVmBackupArchive[], areBackupArchivesReady: true }),
  }
)
