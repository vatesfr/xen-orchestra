import {
  type BackupArchiveRestorePoolMetadataPayload,
  useXoBackupArchiveRestorePoolMetadataJob,
} from '@/modules/backup-archive/jobs/xo-backup-archive-restore-pool-metadata.job.ts'
import type { FrontXoPoolBackupArchive } from '@/modules/backup-archive/remote-resources/use-xo-pool-backup-archive-collection.ts'
import type { FrontXoPool } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import { useOverlay } from '@core/packages/overlay/use-overlay.ts'
import { toComputed } from '@core/utils/to-computed.util.ts'
import { type MaybeRefOrGetter, ref } from 'vue'

export function useRestorePoolBackupArchive(rawBackupArchive: MaybeRefOrGetter<FrontXoPoolBackupArchive>) {
  const backupArchive = toComputed(rawBackupArchive)

  const payload = ref<BackupArchiveRestorePoolMetadataPayload>()

  const {
    run,
    canRun: canRestorePoolBackupArchive,
    isRunning: isRestoringPoolBackupArchive,
    errorMessage: restorePoolBackupArchiveErrorMessage,
    isRestricted: isRestorePoolBackupArchiveRestricted,
  } = useXoBackupArchiveRestorePoolMetadataJob(backupArchive, payload)

  const { open } = useOverlay({
    component: () => import('@/modules/backup-archive/components/drawer/RestorePoolBackupArchiveDrawer.vue'),
    events: {
      onConfirm: (poolId: FrontXoPool['id']) => {
        payload.value = { poolId }

        run({ detached: true })
      },
      onCancel: true,
    },
  })

  function restorePoolBackupArchive() {
    return open({ props: { backupArchive: backupArchive.value } })
  }

  return {
    restorePoolBackupArchive,
    canRestorePoolBackupArchive,
    isRestoringPoolBackupArchive,
    restorePoolBackupArchiveErrorMessage,
    isRestorePoolBackupArchiveRestricted,
  }
}
