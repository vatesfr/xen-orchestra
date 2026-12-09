import { xoBackupArchivesArg } from '@/modules/backup-archive/jobs/xo-backup-archive-args.ts'
import type { FrontXoBackupArchive } from '@/modules/backup-archive/types/xo-backup-archive.type.ts'
import { fetchPost } from '@/shared/utils/fetch.util.ts'
import { defineJob, JobError, JobRunningError } from '@core/packages/job'
import { useI18n } from 'vue-i18n'

export const useXoBackupArchiveDeleteJob = defineJob('backup-archive.delete', [xoBackupArchivesArg], () => {
  const { t } = useI18n()

  return {
    async run(backupArchives: FrontXoBackupArchive[]) {
      const ids = backupArchives.map(backupArchive => backupArchive.id)

      const [result] = await Promise.allSettled([fetchPost('backup-archives/actions/delete', { ids })])

      if (result.status === 'rejected') {
        console.error('Failed to delete backup archives:', ids, result.reason)
      }

      return ids.map(() => result)
    },

    validate: (isRunning, backupArchives: FrontXoBackupArchive[] | undefined) => {
      if (!backupArchives || backupArchives.length === 0) {
        throw new JobError(t('job:backup-archive-delete:missing-backup-archive'))
      }

      if (isRunning) {
        throw new JobRunningError(t('job:backup-archive-delete:in-progress'))
      }
    },
  }
})
