import type { FrontXoPoolBackupArchive } from '@/modules/backup-archive/remote-resources/use-xo-pool-backup-archive-collection.ts'
import type { FrontXoBackupArchive } from '@/modules/backup-archive/types/xo-backup-archive.type.ts'
import { defineJobArg } from '@core/packages/job'

export const xoBackupArchivesArg = defineJobArg({
  identify: (backupArchive: FrontXoBackupArchive) => backupArchive.id,
  toArray: true,
})

export const xoPoolBackupArchiveArg = defineJobArg({
  identify: (backupArchive: FrontXoPoolBackupArchive) => backupArchive.id,
  toArray: false,
})
