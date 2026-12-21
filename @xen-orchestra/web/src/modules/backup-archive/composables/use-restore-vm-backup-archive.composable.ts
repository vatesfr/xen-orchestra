import type { RestoreVmBackupArchiveConfirmPayload } from '@/modules/backup-archive/form/restore/use-restore-vm-backup-archive-form.ts'
import {
  useXoBackupArchiveAttachDiskJob,
  type VmBackupArchiveAttachDiskPayload,
} from '@/modules/backup-archive/jobs/xo-backup-archive-attach-disk.job.ts'
import {
  useXoBackupArchiveDownloadFilesJob,
  type VmBackupArchiveDownloadFilesPayload,
} from '@/modules/backup-archive/jobs/xo-backup-archive-download-files.job.ts'
import {
  useXoBackupArchiveRestoreVmJob,
  type VmBackupArchiveRestoreVmPayload,
} from '@/modules/backup-archive/jobs/xo-backup-archive-restore-vm.job.ts'
import type { FrontXoVmBackupArchive } from '@/modules/backup-archive/remote-resources/use-xo-vm-backup-archive-collection.ts'
import { useOverlay } from '@core/packages/overlay/use-overlay.ts'
import { toComputed } from '@core/utils/to-computed.util.ts'
import { reactiveComputed } from '@vueuse/core'
import { computed, type MaybeRefOrGetter, ref } from 'vue'

export function useRestoreVmBackupArchive(rawBackupArchive: MaybeRefOrGetter<FrontXoVmBackupArchive>) {
  const backupArchive = toComputed(rawBackupArchive)

  const restoreVmPayload = ref<VmBackupArchiveRestoreVmPayload>()

  const attachDiskPayload = ref<VmBackupArchiveAttachDiskPayload>()

  const downloadFilesPayload = ref<VmBackupArchiveDownloadFilesPayload>()

  const { run: runRestoreVm, isRestricted: isRestoreVmRestricted } = useXoBackupArchiveRestoreVmJob(
    backupArchive,
    restoreVmPayload
  )

  const { run: runAttachDisk, isRestricted: isAttachDiskRestricted } = useXoBackupArchiveAttachDiskJob(
    backupArchive,
    attachDiskPayload
  )

  const { run: runDownloadFiles, isRestricted: isDownloadFilesRestricted } = useXoBackupArchiveDownloadFilesJob(
    backupArchive,
    downloadFilesPayload
  )

  const isRestoreVmBackupArchiveRestricted = computed(
    () => isRestoreVmRestricted.value && isAttachDiskRestricted.value && isDownloadFilesRestricted.value
  )

  const { open } = useOverlay({
    component: () => import('@/modules/backup-archive/components/drawer/RestoreVmBackupArchiveDrawer.vue'),
    events: {
      onConfirm: (confirmPayload: RestoreVmBackupArchiveConfirmPayload) => {
        switch (confirmPayload.restoreType) {
          case 'restore-vm':
            restoreVmPayload.value = confirmPayload.payload
            runRestoreVm({ detached: true })
            break
          case 'attach-disk':
            attachDiskPayload.value = confirmPayload.payload
            runAttachDisk({ detached: true })
            break
          case 'download-files':
            downloadFilesPayload.value = confirmPayload.payload
            runDownloadFiles({ detached: true })
            break
        }
      },
      onCancel: true,
    },
  })

  const props = reactiveComputed(() => ({
    backupArchive: backupArchive.value,
  }))

  function restoreVmBackupArchive() {
    return open({ props })
  }

  return {
    restoreVmBackupArchive,
    isRestoreVmBackupArchiveRestricted,
  }
}
