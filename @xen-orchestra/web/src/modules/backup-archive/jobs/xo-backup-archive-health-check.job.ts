import { xoBackupArchivesArg } from '@/modules/backup-archive/jobs/xo-backup-archive-args.ts'
import {
  backupArchiveFields,
  type FrontXoBackupArchive,
} from '@/modules/backup-archive/types/xo-backup-archive.type.ts'
import { xoSrIdArg } from '@/modules/storage-repository/jobs/xo-sr-args.ts'
import { useJobPrivilegeRequirement } from '@/shared/composables/job-privilege-requirement.composable.ts'
import { useXoTaskUtils } from '@/shared/composables/xo-task-utils.composable.ts'
import { fetchPost } from '@/shared/utils/fetch.util.ts'
import { defineJob, JobError, JobRunningError } from '@core/packages/job'
import type { XoTask } from '@vates/types'
import { useI18n } from 'vue-i18n'

export const useXoBackupArchiveHealthCheckJob = defineJob(
  'backup-archive.health-check',
  [xoBackupArchivesArg, xoSrIdArg],
  () => {
    const { t } = useI18n()

    const { monitorTask } = useXoTaskUtils()

    const { requirePrivilege } = useJobPrivilegeRequirement()

    return {
      async run(backupArchives: FrontXoBackupArchive[], srId: string) {
        const results = await Promise.allSettled(
          backupArchives.map(async backupArchive => {
            const { taskId } = await fetchPost<{ taskId: XoTask['id'] }>(
              `backup-archives/${encodeURIComponent(backupArchive.id)}/actions/health_check`,
              { srId }
            )

            return monitorTask(taskId)
          })
        )

        results.forEach((result, index) => {
          if (result.status === 'rejected') {
            console.error(`Failed to health check backup archive ${backupArchives[index].id}:`, result.reason)
          }
        })

        return results
      },

      validate: (isRunning, backupArchives: FrontXoBackupArchive[] | undefined) => {
        if (isRunning) {
          throw new JobRunningError(t('job:backup-archive-health-check:in-progress'))
        }

        requirePrivilege({ resource: 'sr', action: 'import:vm', objects: {}, knownFields: [] })

        if (!backupArchives || backupArchives.length === 0) {
          throw new JobError(t('job:backup-archive-health-check:missing-backup-archive'))
        }

        requirePrivilege({
          resource: 'backup-archive',
          action: 'health-check',
          objects: backupArchives,
          knownFields: backupArchiveFields,
        })
      },
    }
  }
)
