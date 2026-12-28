import type { FrontXoConfigBackupArchive } from '@/modules/backup-archive/remote-resources/use-xo-config-backup-archive-collection.ts'
import type { FrontXoBackupRepository } from '@/modules/backup-repository/remote-resources/use-xo-backup-repository-collection.ts'
import type { XoVmBackupJob } from '@vates/types'

/**
 * Builds a fully-populated `FrontXoConfigBackupArchive` for use in tests. Pass `overrides` to
 * tweak only the fields relevant to the case under test.
 */
export function createConfigBackupArchive(
  overrides: Partial<FrontXoConfigBackupArchive> = {}
): FrontXoConfigBackupArchive {
  return {
    id: 'config-backup-archive-123' as FrontXoConfigBackupArchive['id'],
    type: 'xo-config-backup',
    backupRepository: 'backup-repository-123' as FrontXoBackupRepository['id'],
    jobId: 'backup-job-456' as XoVmBackupJob['id'],
    jobName: 'Archived job',
    timestamp: 1_700_000_000_000,
    ...overrides,
  }
}
