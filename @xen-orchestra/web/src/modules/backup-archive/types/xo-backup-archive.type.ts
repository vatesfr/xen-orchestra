import type { FrontXoConfigBackupArchive } from '@/modules/backup-archive/remote-resources/use-xo-config-backup-archive-collection.ts'
import type { FrontXoPoolBackupArchive } from '@/modules/backup-archive/remote-resources/use-xo-pool-backup-archive-collection.ts'
import type { FrontXoVmBackupArchive } from '@/modules/backup-archive/remote-resources/use-xo-vm-backup-archive-collection.ts'

export type VmBackupArchiveFilterableData = FrontXoVmBackupArchive & {
  vmName: string
  backupRepositoryName: string | undefined
}

export type ConfigBackupArchiveFilterableData = FrontXoConfigBackupArchive & {
  backupRepositoryName: string | undefined
}

export type PoolBackupArchiveFilterableData = FrontXoPoolBackupArchive & {
  poolName: string
  backupRepositoryName: string | undefined
}

export type FrontXoBackupArchive = FrontXoVmBackupArchive | FrontXoConfigBackupArchive | FrontXoPoolBackupArchive

export const backupArchiveFields = [
  'id',
  'type',
  'timestamp',
  'jobId',
  'backupRepository',
] as const satisfies readonly (keyof FrontXoBackupArchive)[]
