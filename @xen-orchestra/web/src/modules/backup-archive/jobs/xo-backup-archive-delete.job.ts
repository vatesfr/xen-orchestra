import { xoBackupArchivesArg } from '@/modules/backup-archive/jobs/xo-backup-archive-args.ts'
import {
  backupArchiveFields,
  type FrontXoBackupArchive,
} from '@/modules/backup-archive/types/xo-backup-archive.type.ts'
import { useJobPrivilegeRequirement } from '@/shared/composables/job-privilege-requirement.composable.ts'
import { useXoTaskUtils } from '@/shared/composables/xo-task-utils.composable.ts'
import { fetchPost } from '@/shared/utils/fetch.util.ts'
import { defineJob, JobError, JobRunningError } from '@core/packages/job'
import type { XoTask } from '@vates/types'
import { useI18n } from 'vue-i18n'

export const useXoBackupArchiveDeleteJob = defineJob('backup-archive.delete', [xoBackupArchivesArg], () => {
  const { t } = useI18n()

  const { monitorTask } = useXoTaskUtils()

  const { requirePrivilege } = useJobPrivilegeRequirement()

  return {
    async run(backupArchives: FrontXoBackupArchive[]) {
      const ids = backupArchives.map(backupArchive => backupArchive.id)

      const [result] = await Promise.allSettled([
        fetchPost<{ taskId: XoTask['id'] }>('backup-archives/actions/delete', { ids }).then(({ taskId }) =>
          monitorTask(taskId)
        ),
      ])

      if (result.status === 'rejected') {
        console.error('Failed to delete backup archives:', ids, result.reason)
      }

      return ids.map(() => result)
    },

    validate: (isRunning, backupArchives: FrontXoBackupArchive[] | undefined) => {
      if (isRunning) {
        throw new JobRunningError(t('job:backup-archive-delete:in-progress'))
      }

      if (!backupArchives || backupArchives.length === 0) {
        throw new JobError(t('job:backup-archive-delete:missing-backup-archive'))
      }

      requirePrivilege({
        resource: 'backup-archive',
        action: 'delete',
        objects: backupArchives,
        knownFields: backupArchiveFields,
      })
    },
  }
})
