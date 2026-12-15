import type { VmBackupArchiveRestoreVmPayload } from '@/modules/backup-archive/jobs/xo-backup-archive-restore-vm.job.ts'
import { defineJobArg } from '@core/packages/job'

export const restoreVmPayloadArg = defineJobArg<VmBackupArchiveRestoreVmPayload>({
  identify: false,
  toArray: false,
})
