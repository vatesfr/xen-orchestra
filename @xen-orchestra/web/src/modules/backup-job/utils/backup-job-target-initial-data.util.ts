import type { BackupJobTargetBackupRepositoryFormData } from '@/modules/backup-job/form/target/use-backup-job-target-backup-repository-form.ts'
import type { BackupJobTargetHealthCheckFormData } from '@/modules/backup-job/form/target/use-backup-job-target-health-check-form.ts'
import type { BackupJobTargetStorageRepositoryFormData } from '@/modules/backup-job/form/target/use-backup-job-target-storage-repository-form.ts'
import type {
  FrontAnyXoBackupJob,
  FrontXoVmBackupJob,
} from '@/modules/backup-job/remote-resources/use-xo-backup-job-collection.ts'
import {
  BACKUP_REPOSITORY_EXPRESSION_KEY,
  STORAGE_REPOSITORY_EXPRESSION_KEY,
} from '@/modules/backup-job/utils/backup-job-expression-context.util.ts'
import {
  createTargetBackupRepositoryFormData,
  createTargetHealthCheckFormData,
  createTargetStorageRepositoryFormData,
} from '@/modules/backup-job/utils/backup-job-form-default-data.util.ts'
import {
  getLongTermRetentionKeep,
  LONG_TERM_RETENTION_FIELDS,
} from '@/modules/backup-job/utils/backup-job-long-term-retention.util.ts'
import { parseHealthCheckVmTags, parseRunSelection } from '@/modules/backup-job/utils/backup-job-run-expression.util.ts'
import { toBackupJobScope } from '@/modules/backup-job/utils/backup-job-scope.util.ts'
import { type RawBackupJobSettings, toNumber } from '@/modules/backup-job/utils/backup-job-settings.util.ts'
import type { FrontXoBackupRepository } from '@/modules/backup-repository/remote-resources/use-xo-backup-repository-collection.ts'
import type { FrontXoSr } from '@/modules/storage-repository/remote-resources/use-xo-sr-collection.ts'

function getHealthCheckTimeout(timeout: unknown): number | undefined {
  if (typeof timeout !== 'string' || !timeout.endsWith('m')) {
    return undefined
  }

  const minutes = Number(timeout.slice(0, -1))

  return Number.isNaN(minutes) ? undefined : minutes
}

export function getBackupJobBackupRepositoryInitialData(
  backupJob: FrontAnyXoBackupJob,
  general: RawBackupJobSettings,
  schedule: RawBackupJobSettings
): BackupJobTargetBackupRepositoryFormData {
  const backupRepository = createTargetBackupRepositoryFormData()
  const scope = toBackupJobScope<FrontXoBackupRepository['id']>(backupJob.remotes, BACKUP_REPOSITORY_EXPRESSION_KEY)
  const longTermRetention = (general.longTermRetention ?? {}) as Record<
    string,
    { retention: number; settings: RawBackupJobSettings } | undefined
  >

  backupRepository.backupRepositoryScopeType = scope.scopeType
  backupRepository.backupRepositoryIds = scope.ids
  backupRepository.backupRepositoryFilter = scope.filter
  backupRepository.backupDistribution = general.distributeBackups === true ? 'distribute' : 'every'
  backupRepository.exportRetention = toNumber(schedule.exportRetention)
  backupRepository.mergeBackupsSynchronously = general.mergeBackupsSynchronously === true

  for (const { period, retention, keep } of LONG_TERM_RETENTION_FIELDS) {
    const periodRetention = longTermRetention[period]

    if (periodRetention !== undefined) {
      backupRepository[retention] = periodRetention.retention
      backupRepository[keep] = getLongTermRetentionKeep(period, periodRetention.settings)
    }
  }

  return backupRepository
}

export function getBackupJobStorageRepositoryInitialData(
  backupJob: FrontXoVmBackupJob,
  general: RawBackupJobSettings,
  schedule: RawBackupJobSettings
): BackupJobTargetStorageRepositoryFormData {
  const scope = toBackupJobScope<FrontXoSr['id']>(backupJob.srs, STORAGE_REPOSITORY_EXPRESSION_KEY)

  return {
    ...createTargetStorageRepositoryFormData(),
    storageRepositoryScopeType: scope.scopeType,
    storageRepositoryIds: scope.ids,
    storageRepositoryFilter: scope.filter,
    replicaDistribution: general.distributeReplications === true ? 'distribute' : 'every',
    copyRetention: toNumber(schedule.copyRetention),
  }
}

export function getBackupJobHealthCheckInitialData(
  general: RawBackupJobSettings,
  schedule: RawBackupJobSettings
): BackupJobTargetHealthCheckFormData {
  const healthCheck = createTargetHealthCheckFormData()
  const vmsWithTags = schedule.healthCheckVmsWithTags

  if (vmsWithTags === undefined) {
    return healthCheck
  }

  healthCheck.healthCheckEnabled = true
  healthCheck.healthCheckSr = schedule.healthCheckSr as BackupJobTargetHealthCheckFormData['healthCheckSr']
  healthCheck.healthCheckTimeout = getHealthCheckTimeout(general.healthCheckTimeout) ?? healthCheck.healthCheckTimeout

  if (Array.isArray(vmsWithTags)) {
    healthCheck.healthCheckVmTags = vmsWithTags

    return healthCheck
  }

  if (typeof vmsWithTags === 'string') {
    const { monthDays, weekDays, hours } = parseRunSelection(vmsWithTags)

    healthCheck.healthCheckSchedule = 'dynamic'
    healthCheck.healthCheckVmTags = parseHealthCheckVmTags(vmsWithTags)
    healthCheck.healthCheckMonthDays = monthDays
    healthCheck.healthCheckWeekDays = weekDays
    healthCheck.healthCheckHours = hours
  }

  return healthCheck
}
