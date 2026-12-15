import type { FrontXoVmBackupArchive } from '@/modules/backup-archive/remote-resources/use-xo-vm-backup-archive-collection.ts'
import { defineJobArg } from '@core/packages/job'

export const xoVmBackupArchiveArg = defineJobArg({
  identify: (backupArchive: FrontXoVmBackupArchive) => backupArchive.id,
  toArray: false,
})
