import { xoVmBackupArchiveArg } from '@/modules/backup-archive/jobs/xo-backup-archive-args.ts'
import { restoreVmPayloadArg } from '@/modules/backup-archive/jobs/xo-backup-archive-restore-vm-args.ts'
import {
  type FrontXoVmBackupArchive,
  vmBackupArchiveFields,
} from '@/modules/backup-archive/remote-resources/use-xo-vm-backup-archive-collection.ts'
import type { FrontXoHost } from '@/modules/host/remote-resources/use-xo-host-collection.ts'
import type { FrontXoSr } from '@/modules/storage-repository/remote-resources/use-xo-sr-collection.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { useJobPrivilegeRequirement } from '@/shared/composables/job-privilege-requirement.composable.ts'
import { useXoTaskUtils } from '@/shared/composables/xo-task-utils.composable.ts'
import { fetchPost } from '@/shared/utils/fetch.util.ts'
import { defineJob, JobError, JobRunningError } from '@core/packages/job'
import type { XoTask } from '@vates/types'
import { useI18n } from 'vue-i18n'

export type VmBackupArchiveRestoreDiskTarget =
  | { type: 'restore'; srId?: FrontXoSr['id'] }
  | { type: 'live-mount'; hostId: FrontXoHost['id']; cacheSrId?: FrontXoSr['id'] }
  | { type: 'ignore' }

export type VmBackupArchiveRestoreVmPayload = {
  body: {
    srId: FrontXoSr['id']
    targetByDiskUuid?: Record<string, VmBackupArchiveRestoreDiskTarget>
    newMacAddresses: boolean
    useDifferentialRestore?: boolean
  }
  startVm: boolean
}

export const useXoBackupArchiveRestoreVmJob = defineJob(
  'backup-archive.restore-vm',
  [xoVmBackupArchiveArg, restoreVmPayloadArg],
  () => {
    const { t } = useI18n()

    const { monitorTask } = useXoTaskUtils()

    const { requirePrivilege } = useJobPrivilegeRequirement()

    return {
      async run(backupArchive: FrontXoVmBackupArchive, { body, startVm }: VmBackupArchiveRestoreVmPayload) {
        const { taskId } = await fetchPost<{ taskId: XoTask['id'] }>(
          `backup-archives/${encodeURIComponent(backupArchive.id)}/actions/restore_vm`,
          body
        )

        const { id: vmId } = await monitorTask<{ id: FrontXoVm['id'] }>(taskId)

        if (startVm) {
          const { taskId: startTaskId } = await fetchPost<{ taskId: XoTask['id'] }>(`vms/${vmId}/actions/start`)

          await monitorTask(startTaskId)
        }

        return vmId
      },

      validate(
        isRunning,
        backupArchive: FrontXoVmBackupArchive | undefined,
        payload: VmBackupArchiveRestoreVmPayload | undefined
      ) {
        if (isRunning) {
          throw new JobRunningError(t('job:backup-archive-restore-vm:in-progress'))
        }

        requirePrivilege({ resource: 'sr', action: 'import:vm', objects: {}, knownFields: [] })

        if (backupArchive === undefined) {
          throw new JobError(t('job:backup-archive-restore-vm:missing-backup-archive'))
        }

        requirePrivilege({
          resource: 'backup-archive',
          action: 'restore:vm',
          objects: backupArchive,
          knownFields: vmBackupArchiveFields,
        })

        if (payload === undefined) {
          throw new JobError(t('job:arg:missing-payload'))
        }
      },
    }
  }
)
