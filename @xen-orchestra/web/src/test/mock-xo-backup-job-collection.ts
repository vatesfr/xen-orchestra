import type {
  FrontAnyXoBackupJob,
  useXoBackupJobCollection as realUseXoBackupJobCollection,
} from '@/modules/backup-job/remote-resources/use-xo-backup-job-collection.ts'
import { createMockCollection } from '@/test/find-by-id.ts'
import { mockModule } from '@/test/spy-on-module.ts'
import { ref } from 'vue'

// Shared state of the mocked backup job collection: a test sets the backup jobs it needs, reset it in `beforeEach`
export const backupJobCollectionMock = {
  backupJobs: ref<FrontAnyXoBackupJob[]>([]),
  reset() {
    this.backupJobs.value = []
  },
}

// Mocked with `mockXoBackupJobCollection()`
export const useXoBackupJobCollection = (() => ({
  ...createMockCollection('BackupJob', 'BackupJobs', backupJobCollectionMock.backupJobs),
})) as unknown as typeof realUseXoBackupJobCollection

// Replaces the module in every test of the file: call it at the top level of the test file
export function mockXoBackupJobCollection() {
  mockModule(
    import('@/modules/backup-job/remote-resources/use-xo-backup-job-collection.ts'),
    () => import('@/test/mock-xo-backup-job-collection.ts')
  )
}
