import type { FrontXoConfigBackupArchive } from '@/modules/backup-archive/remote-resources/use-xo-config-backup-archive-collection.ts'
import type { FrontXoBackupArchive } from '@/modules/backup-archive/types/xo-backup-archive.type.ts'
import { defineJobArg } from '@core/packages/job'

export const xoBackupArchivesArg = defineJobArg({
  identify: (backupArchive: FrontXoBackupArchive) => backupArchive.id,
  toArray: true,
})

export const xoConfigBackupArchiveArg = defineJobArg({
  identify: (backupArchive: FrontXoConfigBackupArchive) => backupArchive.id,
  toArray: false,
})
