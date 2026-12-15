import type { VmBackupArchiveAttachDiskPayload } from '@/modules/backup-archive/jobs/xo-backup-archive-attach-disk.job.ts'
import { defineJobArg } from '@core/packages/job'

export const attachDiskPayloadArg = defineJobArg<VmBackupArchiveAttachDiskPayload>({
  identify: false,
  toArray: false,
})
