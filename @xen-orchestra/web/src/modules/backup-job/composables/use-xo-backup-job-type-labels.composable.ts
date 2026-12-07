import type { FrontAnyXoBackupJob } from '@/modules/backup-job/remote-resources/use-xo-backup-job-collection.ts'
import { hasBackupJobTarget } from '@/modules/backup-job/utils/backup-job-scope.util.ts'
import { hasBackupJobSnapshotRetention } from '@/modules/backup-job/utils/xo-backup-job.util.ts'
import { toComputed } from '@core/utils/to-computed.util.ts'
import { computed, type MaybeRefOrGetter } from 'vue'
import { useI18n } from 'vue-i18n'

export function useXoBackupJobTypeLabels(rawBackupJob: MaybeRefOrGetter<FrontAnyXoBackupJob>) {
  const backupJob = toComputed(rawBackupJob)

  const { t } = useI18n()

  return computed(() => {
    const job = backupJob.value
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
  })
}
