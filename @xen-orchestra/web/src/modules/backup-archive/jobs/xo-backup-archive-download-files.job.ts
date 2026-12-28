import { xoVmBackupArchiveArg } from '@/modules/backup-archive/jobs/xo-backup-archive-args.ts'
import { downloadFilesPayloadArg } from '@/modules/backup-archive/jobs/xo-backup-archive-download-files-args.ts'
import {
  type FrontXoVmBackupArchive,
  vmBackupArchiveFields,
} from '@/modules/backup-archive/remote-resources/use-xo-vm-backup-archive-collection.ts'
import { useJobPrivilegeRequirement } from '@/shared/composables/job-privilege-requirement.composable.ts'
import { defineJob, JobError, JobRunningError } from '@core/packages/job'
import { downloadFile } from '@core/utils/download-file.utils.ts'
import { useI18n } from 'vue-i18n'

export type VmBackupArchiveDownloadFilesPayload = {
  url: string
}

export const useXoBackupArchiveDownloadFilesJob = defineJob(
  'backup-archive.download-files',
  [xoVmBackupArchiveArg, downloadFilesPayloadArg],
  () => {
    const { t } = useI18n()

    const { requirePrivilege } = useJobPrivilegeRequirement()

    return {
      async run(_backupArchive: FrontXoVmBackupArchive, { url }: VmBackupArchiveDownloadFilesPayload) {
        downloadFile(url, '')
      },

      validate(
        isRunning,
        backupArchive: FrontXoVmBackupArchive | undefined,
        payload: VmBackupArchiveDownloadFilesPayload | undefined
      ) {
        if (isRunning) {
          throw new JobRunningError(t('job:backup-archive-download-files:in-progress'))
        }

        if (backupArchive === undefined) {
          throw new JobError(t('job:backup-archive-download-files:missing-backup-archive'))
        }

        requirePrivilege({
          resource: 'backup-archive',
          action: 'mount',
          objects: backupArchive,
          knownFields: vmBackupArchiveFields,
        })

        if (payload === undefined) {
          throw new JobError(t('job:arg:missing-payload'))
        }
      },
    }
  }
)
