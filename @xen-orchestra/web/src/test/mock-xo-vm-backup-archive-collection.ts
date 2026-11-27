import type {
  FrontXoVmBackupArchive,
  useXoVmBackupArchiveCollection as realUseXoVmBackupArchiveCollection,
} from '@/modules/vm/remote-resources/use-xo-vm-backup-archive-collection.ts'
import { createMockCollection } from '@/test/find-by-id.ts'
import { mockModule } from '@/test/spy-on-module.ts'
import { ref } from 'vue'

// Shared state of the mocked VM backup archive collection: a test sets the backup archives it needs, reset it in
// `beforeEach`
export const vmBackupArchiveCollectionMock = {
  backupArchives: ref<FrontXoVmBackupArchive[]>([]),
  areBackupArchivesReady: ref(true),
  reset() {
    this.backupArchives.value = []
    this.areBackupArchivesReady.value = true
  },
}

// Mocked with `mockXoVmBackupArchiveCollection()`: it answers the same archives whatever backup repositories it is
// given
export const useXoVmBackupArchiveCollection = (() => ({
  ...createMockCollection(
    'BackupArchive',
    'BackupArchives',
    vmBackupArchiveCollectionMock.backupArchives,
    vmBackupArchiveCollectionMock.areBackupArchivesReady
  ),
})) as unknown as typeof realUseXoVmBackupArchiveCollection

// Replaces the module in every test of the file: call it at the top level of the test file
export function mockXoVmBackupArchiveCollection() {
  mockModule(
    import('@/modules/vm/remote-resources/use-xo-vm-backup-archive-collection.ts'),
    () => import('@/test/mock-xo-vm-backup-archive-collection.ts')
  )
}
