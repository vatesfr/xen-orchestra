import type { VmBackupArchiveDownloadFilesPayload } from '@/modules/backup-archive/jobs/xo-backup-archive-download-files.job.ts'
import { defineJobArg } from '@core/packages/job'

export const downloadFilesPayloadArg = defineJobArg<VmBackupArchiveDownloadFilesPayload>({
  identify: false,
  toArray: false,
})
