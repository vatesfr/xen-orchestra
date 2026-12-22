import { useXoBackupArchiveRestoreXoConfigJob } from '@/modules/backup-archive/jobs/xo-backup-archive-restore-xo-config.job.ts'
import type { FrontXoConfigBackupArchive } from '@/modules/backup-archive/remote-resources/use-xo-config-backup-archive-collection.ts'
import { useOverlay } from '@core/packages/overlay/use-overlay.ts'
import { formatDateTime } from '@core/utils/time.util.ts'
import { toComputed } from '@core/utils/to-computed.util.ts'
import type { MaybeRefOrGetter } from 'vue'

export function useRestoreConfigBackupArchive(rawBackupArchive: MaybeRefOrGetter<FrontXoConfigBackupArchive>) {
  const backupArchive = toComputed(rawBackupArchive)

  const {
    run,
    canRun: canRestoreConfigBackupArchive,
    isRunning: isRestoringConfigBackupArchive,
    errorMessage: restoreConfigBackupArchiveErrorMessage,
    isRestricted: isRestoreConfigBackupArchiveRestricted,
  } = useXoBackupArchiveRestoreXoConfigJob(backupArchive)

  const { open } = useOverlay({
    component: () => import('@/modules/backup-archive/components/modal/ConfigBackupArchiveRestoreModal.vue'),
    events: {
      onConfirm: () => run({ detached: true }),
      onCancel: true,
    },
  })

  function restoreConfigBackupArchive() {
    return open({ props: { date: formatDateTime(backupArchive.value.timestamp) } })
  }

  return {
    restoreConfigBackupArchive,
    canRestoreConfigBackupArchive,
    isRestoringConfigBackupArchive,
    restoreConfigBackupArchiveErrorMessage,
    isRestoreConfigBackupArchiveRestricted,
  }
}
