import type {
  FrontXoBackupRepository,
  useXoBackupRepositoryCollection as realUseXoBackupRepositoryCollection,
} from '@/modules/backup-repository/remote-resources/use-xo-backup-repository-collection.ts'
import { createMockCollection } from '@/test/find-by-id.ts'
import { mockModule } from '@/test/spy-on-module.ts'
import { ref } from 'vue'

// Shared state of the mocked backup repository collection: a test sets the backup repositories it needs, reset it in
// `beforeEach`
export const backupRepositoryCollectionMock = {
  backupRepositories: ref<FrontXoBackupRepository[]>([]),
  areBackupRepositoriesReady: ref(true),
  reset() {
    this.backupRepositories.value = []
    this.areBackupRepositoriesReady.value = true
  },
}

// Mocked with `mockXoBackupRepositoryCollection()`
export const useXoBackupRepositoryCollection = (() => ({
  ...createMockCollection(
    'BackupRepository',
    'BackupRepositories',
    backupRepositoryCollectionMock.backupRepositories,
    backupRepositoryCollectionMock.areBackupRepositoriesReady
  ),
})) as unknown as typeof realUseXoBackupRepositoryCollection

// Replaces the module in every test of the file: call it at the top level of the test file
export function mockXoBackupRepositoryCollection() {
  mockModule(
    import('@/modules/backup-repository/remote-resources/use-xo-backup-repository-collection.ts'),
    () => import('@/test/mock-xo-backup-repository-collection.ts')
  )
}
