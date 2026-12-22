import { xoPoolBackupArchiveArg } from '@/modules/backup-archive/jobs/xo-backup-archive-args.ts'
import { restorePoolMetadataPayloadArg } from '@/modules/backup-archive/jobs/xo-backup-archive-restore-pool-metadata-args.ts'
import type { FrontXoPoolBackupArchive } from '@/modules/backup-archive/remote-resources/use-xo-pool-backup-archive-collection.ts'
import { backupArchiveFields } from '@/modules/backup-archive/types/xo-backup-archive.type.ts'
import {
  type FrontXoPool,
  poolFields,
  useXoPoolCollection,
} from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import { useJobPrivilegeRequirement } from '@/shared/composables/job-privilege-requirement.composable.ts'
import { useXoTaskUtils } from '@/shared/composables/xo-task-utils.composable.ts'
import { fetchPost } from '@/shared/utils/fetch.util.ts'
import { defineJob, JobError, JobRunningError } from '@core/packages/job'
import type { XoTask } from '@vates/types'
import { useI18n } from 'vue-i18n'

export type BackupArchiveRestorePoolMetadataPayload = {
  poolId: FrontXoPool['id']
}

export const useXoBackupArchiveRestorePoolMetadataJob = defineJob(
  'backup-archive.restore-pool-metadata',
  [xoPoolBackupArchiveArg, restorePoolMetadataPayloadArg],
  () => {
    const { t } = useI18n()

    const { monitorTask } = useXoTaskUtils()

    const { getPoolById } = useXoPoolCollection()

    const { requirePrivilege } = useJobPrivilegeRequirement()

    return {
      async run(backupArchive: FrontXoPoolBackupArchive, { poolId }: BackupArchiveRestorePoolMetadataPayload) {
        const { taskId } = await fetchPost<{ taskId: XoTask['id'] }>(
          `backup-archives/${encodeURIComponent(backupArchive.id)}/actions/restore_pool_metadata`,
          { poolId }
        )

        await monitorTask(taskId)
      },

      validate(
        isRunning,
        backupArchive: FrontXoPoolBackupArchive | undefined,
        payload: BackupArchiveRestorePoolMetadataPayload | undefined
      ) {
        if (isRunning) {
          throw new JobRunningError(t('job:backup-archive-restore-pool-metadata:in-progress'))
        }

        if (backupArchive === undefined) {
          throw new JobError(t('job:backup-archive-restore-pool-metadata:missing-backup-archive'))
        }

        requirePrivilege({
          resource: 'backup-archive',
          action: 'restore:pool-metadata',
          objects: backupArchive,
          knownFields: backupArchiveFields,
        })

        const pool = payload === undefined ? undefined : getPoolById(payload.poolId)

        if (pool === undefined) {
          requirePrivilege({ resource: 'pool', action: 'restore-metadata', objects: {}, knownFields: [] })

          return
        }

        requirePrivilege({ resource: 'pool', action: 'restore-metadata', objects: pool, knownFields: poolFields })
      },
    }
  }
)
