import { useXoBackupArchiveHealthCheckJob } from '@/modules/backup-archive/jobs/xo-backup-archive-health-check.job.ts'
import type { FrontXoBackupArchive } from '@/modules/backup-archive/types/xo-backup-archive.type.ts'
import type { FrontXoSr } from '@/modules/storage-repository/remote-resources/use-xo-sr-collection.ts'
import { useOverlay } from '@core/packages/overlay/use-overlay.ts'
import { toComputed } from '@core/utils/to-computed.util.ts'
import { type MaybeRefOrGetter, ref } from 'vue'

export function useBackupArchiveHealthCheck(rawBackupArchive: MaybeRefOrGetter<FrontXoBackupArchive>) {
  const backupArchive = toComputed(rawBackupArchive)

  const srId = ref<string | undefined>(undefined)

  const {
    run,
    canRun: canHealthCheckBackupArchive,
    isRunning: isHealthCheckingBackupArchive,
    errorMessage: healthCheckBackupArchiveErrorMessage,
    isRestricted: isHealthCheckBackupArchiveRestricted,
  } = useXoBackupArchiveHealthCheckJob(() => [backupArchive.value], srId)

  const { open: healthCheckBackupArchive } = useOverlay({
    component: () => import('@/modules/backup-archive/components/drawer/BackupArchiveHealthCheckDrawer.vue'),
    events: {
      onConfirm: (selectedSrId: FrontXoSr['id']) => {
        srId.value = selectedSrId

        run({ detached: true })
      },
      onCancel: true,
    },
  })

  return {
    healthCheckBackupArchive,
    canHealthCheckBackupArchive,
    isHealthCheckingBackupArchive,
    healthCheckBackupArchiveErrorMessage,
    isHealthCheckBackupArchiveRestricted,
  }
}
