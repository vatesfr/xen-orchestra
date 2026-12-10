import type { FrontAnyXoBackupJob } from '@/modules/backup-job/remote-resources/use-xo-backup-job-collection.ts'
import { hasBackupJobTarget } from '@/modules/backup-job/utils/backup-job-scope.util.ts'
import { hasBackupJobSnapshotRetention } from '@/modules/backup-job/utils/xo-backup-job.util.ts'
import { useI18n } from 'vue-i18n'

export function useXoBackupJobTypeLabels() {
  const { t } = useI18n()

  function getBackupJobTypeLabels(job: FrontAnyXoBackupJob) {
    const labels: string[] = []

    switch (job.type) {
      case 'backup':
        if (hasBackupJobSnapshotRetention(job)) {
          labels.push(t('backup:rolling-snapshot'))
        }

        if (hasBackupJobTarget(job.remotes)) {
          labels.push(t('backup:vms-backup'))
        }

        if (hasBackupJobTarget(job.srs)) {
          labels.push(t('backup:vms-replication'))
        }
        break
      case 'metadataBackup':
        if (hasBackupJobTarget(job.pools)) {
          labels.push(t('backup:pool-metadata'))
        }

        if (job.xoMetadata) {
          labels.push(t('backup:xo-config'))
        }
        break
      case 'mirrorBackup':
        labels.push(t('backup:vms-mirror'))
        break
    }

    return labels
  }

  return { getBackupJobTypeLabels }
}
