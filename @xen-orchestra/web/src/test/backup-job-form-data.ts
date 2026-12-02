import type { BackupJobTargetBackupRepositoryFormData } from '@/modules/backup-job/form/target/use-backup-job-target-backup-repository-form.ts'
import type { BackupJobTargetHealthCheckFormData } from '@/modules/backup-job/form/target/use-backup-job-target-health-check-form.ts'
import type { BackupJobTargetStorageRepositoryFormData } from '@/modules/backup-job/form/target/use-backup-job-target-storage-repository-form.ts'
import type { BackupJobPlanningFormData } from '@/modules/backup-job/form/use-backup-job-planning-form.ts'
import type { BackupJobSourceFormData } from '@/modules/backup-job/form/use-backup-job-source-form.ts'
import type { BackupJobTargetFormData } from '@/modules/backup-job/form/use-backup-job-target-form.ts'
import type { BackupJobTransferFormData } from '@/modules/backup-job/form/use-backup-job-transfer-form.ts'

// The form data of each section of a backup job form: a VM delta backup of every VM, to a backup repository

export function createBackupJobSourceFormData(
  overrides: Partial<BackupJobSourceFormData> = {}
): BackupJobSourceFormData {
  return {
    name: 'Daily backup',
    enabled: true,
    dataSource: 'vm',
    mode: 'delta',
    saveXoConfig: false,
    savePoolsMetadata: true,
    proxy: undefined,
    sourceBackupRepository: undefined,
    scopeType: 'all',
    vmIds: [],
    vmFilter: '',
    poolIds: [],
    poolFilter: '',
    ...overrides,
  }
}

export function createBackupJobTransferFormData(
  overrides: Partial<BackupJobTransferFormData> = {}
): BackupJobTransferFormData {
  return {
    maxExportRate: undefined,
    concurrency: 2,
    compression: '',
    keyBackup: 'never',
    keyBackupMonthDays: [],
    keyBackupWeekDays: [],
    keyBackupHours: [],
    preferNbd: true,
    nbdConcurrency: 1,
    offlineBackup: false,
    snapshotMode: 'default',
    snapshotSync: 'none',
    snapshotSyncTag: undefined,
    snapshotRetention: 1,
    ...overrides,
  }
}

export function createBackupJobPlanningFormData(
  overrides: Partial<BackupJobPlanningFormData> = {}
): BackupJobPlanningFormData {
  return {
    cron: '0 0 * * *',
    timezone: 'Europe/Paris',
    timeout: undefined,
    nRetriesVmBackupFailures: undefined,
    reportWhen: 'failure',
    reportRecipients: [],
    hideSuccessfulItems: false,
    ...overrides,
  }
}

export function createBackupJobTargetBackupRepositoryFormData(
  overrides: Partial<BackupJobTargetBackupRepositoryFormData> = {}
): BackupJobTargetBackupRepositoryFormData {
  return {
    targetProxy: undefined,
    backupRepositoryScopeType: 'all',
    backupRepositoryIds: [],
    backupRepositoryFilter: '',
    backupDistribution: 'every',
    exportRetention: 3,
    ltrDailyRetention: 0,
    ltrDailyKeep: undefined,
    ltrWeeklyRetention: 0,
    ltrWeeklyKeep: undefined,
    ltrMonthlyRetention: 0,
    ltrMonthlyKeep: undefined,
    ltrYearlyRetention: 0,
    ltrYearlyKeep: undefined,
    strictGfs: false,
    mergeBackupsSynchronously: false,
    ...overrides,
  }
}

export function createBackupJobTargetStorageRepositoryFormData(
  overrides: Partial<BackupJobTargetStorageRepositoryFormData> = {}
): BackupJobTargetStorageRepositoryFormData {
  return {
    storageRepositoryScopeType: 'all',
    storageRepositoryIds: [],
    storageRepositoryFilter: '',
    replicaDistribution: 'every',
    copyRetention: 2,
    ...overrides,
  }
}

// No health check
export function createBackupJobTargetHealthCheckFormData(
  overrides: Partial<BackupJobTargetHealthCheckFormData> = {}
): BackupJobTargetHealthCheckFormData {
  return {
    healthCheckEnabled: false,
    healthCheckSr: undefined,
    healthCheckVmTags: [],
    healthCheckTimeout: 10,
    healthCheckSchedule: 'always',
    healthCheckMonthDays: [],
    healthCheckWeekDays: [],
    healthCheckHours: [],
    ...overrides,
  }
}

export function createBackupJobTargetFormData(
  overrides: Partial<BackupJobTargetFormData> = {}
): BackupJobTargetFormData {
  return {
    storageTargets: ['backup-repository'],
    backupRepository: createBackupJobTargetBackupRepositoryFormData(),
    storageRepository: createBackupJobTargetStorageRepositoryFormData(),
    healthCheck: createBackupJobTargetHealthCheckFormData(),
    ...overrides,
  }
}
