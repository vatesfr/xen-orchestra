import type { FrontXoBackupArchive } from '@/modules/backup-archive/types/xo-backup-archive.type.ts'
import { defineJobArg } from '@core/packages/job'

export const xoBackupArchivesArg = defineJobArg({
  identify: (backupArchive: FrontXoBackupArchive) => backupArchive.id,
  toArray: true,
})
