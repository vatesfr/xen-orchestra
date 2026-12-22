import type { BackupArchiveRestorePoolMetadataPayload } from '@/modules/backup-archive/jobs/xo-backup-archive-restore-pool-metadata.job.ts'
import { defineJobArg } from '@core/packages/job'

export const restorePoolMetadataPayloadArg = defineJobArg<BackupArchiveRestorePoolMetadataPayload>({
  identify: false,
  toArray: false,
})
