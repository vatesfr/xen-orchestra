import type { FrontXoPoolBackupArchive } from '@/modules/backup-archive/remote-resources/use-xo-pool-backup-archive-collection.ts'
import type { FrontXoBackupRepository } from '@/modules/backup-repository/remote-resources/use-xo-backup-repository-collection.ts'
import type { XoVmBackupJob } from '@vates/types'

/**
 * Builds a fully-populated `FrontXoPoolBackupArchive` for use in tests. Pass `overrides` to
 * tweak only the fields relevant to the case under test, and `pool` to tweak only the backed up pool.
 */
export function createPoolBackupArchive(
  overrides: Partial<Omit<FrontXoPoolBackupArchive, 'pool'>> = {},
  pool: Partial<FrontXoPoolBackupArchive['pool']> = {}
): FrontXoPoolBackupArchive {
  return {
    id: 'pool-backup-archive-123' as FrontXoPoolBackupArchive['id'],
    type: 'xo-pool-metadata-backup',
    backupRepository: 'backup-repository-123' as FrontXoBackupRepository['id'],
    jobId: 'backup-job-456' as XoVmBackupJob['id'],
    jobName: 'Archived job',
    timestamp: 1_700_000_000_000,
    pool: {
      uuid: 'pool-789',
      name_label: 'Archived pool',
      name_description: 'Pool at backup time',
      tags: [],
      ...pool,
    } as FrontXoPoolBackupArchive['pool'],
    ...overrides,
  }
}
