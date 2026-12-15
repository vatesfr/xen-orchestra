import { downloadFilesPayloadArg } from '@/modules/backup-archive/jobs/xo-backup-archive-download-files-args.ts'
import { defineJob, JobError, JobRunningError } from '@core/packages/job'
import { downloadFile } from '@core/utils/download-file.utils.ts'
import { useI18n } from 'vue-i18n'

export type VmBackupArchiveDownloadFilesPayload = {
  url: string
  fileName: string
}

export const useXoBackupArchiveDownloadFilesJob = defineJob(
  'backup-archive.download-files',
  [downloadFilesPayloadArg],
  () => {
    const { t } = useI18n()

    return {
      async run({ url, fileName }: VmBackupArchiveDownloadFilesPayload) {
        downloadFile(url, fileName)
      },

      validate(isRunning, payload: VmBackupArchiveDownloadFilesPayload | undefined) {
        if (isRunning) {
          throw new JobRunningError(t('job:backup-archive-download-files:in-progress'))
        }

        if (payload === undefined) {
          throw new JobError(t('job:arg:missing-payload'))
        }
      },
    }
  }
)
