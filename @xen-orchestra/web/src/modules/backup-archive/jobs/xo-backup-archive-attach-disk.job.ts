import { xoVmBackupArchiveArg } from '@/modules/backup-archive/jobs/xo-backup-archive-args.ts'
import { attachDiskPayloadArg } from '@/modules/backup-archive/jobs/xo-backup-archive-attach-disk-args.ts'
import type { FrontXoVmBackupArchive } from '@/modules/backup-archive/remote-resources/use-xo-vm-backup-archive-collection.ts'
import type { FrontXoHost } from '@/modules/host/remote-resources/use-xo-host-collection.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { useJobPrivilegeRequirement } from '@/shared/composables/job-privilege-requirement.composable.ts'
import { useXoTaskUtils } from '@/shared/composables/xo-task-utils.composable.ts'
import { fetchPost } from '@/shared/utils/fetch.util.ts'
import { defineJob, JobError, JobRunningError } from '@core/packages/job'
import type { XoTask } from '@vates/types'
import { useI18n } from 'vue-i18n'

export type VmBackupArchiveAttachDiskPayload = {
  diskId: string
  hostId: FrontXoHost['id']
  vmId: FrontXoVm['id']
  userdevice: string
}

export const useXoBackupArchiveAttachDiskJob = defineJob(
  'backup-archive.attach-disk',
  [xoVmBackupArchiveArg, attachDiskPayloadArg],
  () => {
    const { t } = useI18n()

    const { monitorTask } = useXoTaskUtils()

    const { requireAdmin } = useJobPrivilegeRequirement()

    return {
      async run(backupArchive: FrontXoVmBackupArchive, { diskId, hostId, vmId, userdevice }: VmBackupArchiveAttachDiskPayload) {
        const { taskId } = await fetchPost<{ taskId: XoTask['id'] }>(
          `backup-archives/${encodeURIComponent(backupArchive.id)}/actions/mount_live_disk`,
          { diskId, hostId }
        )

        const { vdiUuid } = await monitorTask<{ vdiUuid: string }>(taskId)

        const { id } = await fetchPost<{ id: string }>('vbds', {
          VM: vmId,
          VDI: vdiUuid,
          mode: 'RO',
          bootable: false,
          userdevice,
        })

        return id
      },

      validate(isRunning, _backupArchive, payload: VmBackupArchiveAttachDiskPayload | undefined) {
        if (isRunning) {
          throw new JobRunningError(t('job:backup-archive-attach-disk:in-progress'))
        }

        requireAdmin()

        if (payload === undefined) {
          throw new JobError(t('job:arg:missing-payload'))
        }
      },
    }
  }
)
