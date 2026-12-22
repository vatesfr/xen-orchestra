import { xoConfigBackupArchiveArg } from '@/modules/backup-archive/jobs/xo-backup-archive-args.ts'
import type { FrontXoConfigBackupArchive } from '@/modules/backup-archive/remote-resources/use-xo-config-backup-archive-collection.ts'
import { backupArchiveFields } from '@/modules/backup-archive/types/xo-backup-archive.type.ts'
import { useJobPrivilegeRequirement } from '@/shared/composables/job-privilege-requirement.composable.ts'
import { fetchPost } from '@/shared/utils/fetch.util.ts'
import { defineJob, JobError, JobRunningError } from '@core/packages/job'
import { useI18n } from 'vue-i18n'

export const useXoBackupArchiveRestoreXoConfigJob = defineJob(
  'backup-archive.restore-xo-config',
  [xoConfigBackupArchiveArg],
  () => {
    const { t } = useI18n()

    const { requirePrivilege } = useJobPrivilegeRequirement()

    return {
      async run(backupArchive: FrontXoConfigBackupArchive) {
        await fetchPost(`backup-archives/${encodeURIComponent(backupArchive.id)}/actions/restore_xo_config?sync=true`)
      },

      validate(isRunning, backupArchive: FrontXoConfigBackupArchive | undefined) {
        if (isRunning) {
          throw new JobRunningError(t('job:backup-archive-restore-xo-config:in-progress'))
        }

        if (backupArchive === undefined) {
          throw new JobError(t('job:backup-archive-restore-xo-config:missing-backup-archive'))
        }

        requirePrivilege({
          resource: 'backup-archive',
          action: 'restore:xo-config',
          objects: backupArchive,
          knownFields: backupArchiveFields,
        })
      },
    }
  }
)
