import type { FrontAnyXoBackupJob } from '@/modules/backup-job/remote-resources/use-xo-backup-job-collection.ts'
import {
  getDynamicBackupRepositoryTargets,
  getDynamicStorageRepositoryTargets,
} from '@/modules/backup-job/utils/backup-job-dynamic-targets.util.ts'
import {
  BACKUP_REPOSITORY_EXPRESSION_KEY,
  formatContextExpressionQuery,
  STORAGE_REPOSITORY_EXPRESSION_KEY,
} from '@/modules/backup-job/utils/backup-job-expression-context.util.ts'
import { getTargetIds } from '@/modules/backup-job/utils/xo-backup-job.util.ts'
import {
  useXoBackupRepositoryCollection,
  type FrontXoBackupRepository,
} from '@/modules/backup-repository/remote-resources/use-xo-backup-repository-collection.ts'
import {
  useXoSrCollection,
  type FrontXoSr,
} from '@/modules/storage-repository/remote-resources/use-xo-sr-collection.ts'
import { toComputed } from '@core/utils/to-computed.util.ts'
import { computed, type MaybeRefOrGetter } from 'vue'

export function useXoBackupJobTargets(rawBackupJob: MaybeRefOrGetter<FrontAnyXoBackupJob | undefined>) {
  const backupJob = toComputed(rawBackupJob)

  const { srs, getSrsByIds } = useXoSrCollection()

  const { backupRepositories, getBackupRepositoriesByIds } = useXoBackupRepositoryCollection()

  const backupRepositoryTargets = computed(() => {
    if (backupJob.value === undefined) {
      return []
    }

    if (typeof backupJob.value.remotes === 'string') {
      return getDynamicBackupRepositoryTargets(backupRepositories.value, backupJob.value.remotes, backupJob.value.proxy)
    }

    return getBackupRepositoriesByIds(getTargetIds<FrontXoBackupRepository['id']>(backupJob.value.remotes))
  })

  const storageRepositoryTargets = computed(() => {
    if (backupJob.value?.type !== 'backup' || backupJob.value.srs === undefined) {
      return []
    }

    if (typeof backupJob.value.srs === 'string') {
      return getDynamicStorageRepositoryTargets(srs.value, backupJob.value.srs)
    }

    return getSrsByIds(getTargetIds<FrontXoSr['id']>(backupJob.value.srs))
  })

  const backupRepositoryExpression = computed(() =>
    typeof backupJob.value?.remotes === 'string'
      ? formatContextExpressionQuery(BACKUP_REPOSITORY_EXPRESSION_KEY, backupJob.value.remotes)
      : undefined
  )

  const storageRepositoryExpression = computed(() =>
    backupJob.value?.type === 'backup' && typeof backupJob.value.srs === 'string'
      ? formatContextExpressionQuery(STORAGE_REPOSITORY_EXPRESSION_KEY, backupJob.value.srs)
      : undefined
  )

  return { backupRepositoryTargets, storageRepositoryTargets, backupRepositoryExpression, storageRepositoryExpression }
}
