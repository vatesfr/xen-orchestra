import type { BackupJobStorageTarget } from '@/modules/backup-job/form/use-backup-job-target-form.ts'
import type {
  FrontAnyXoBackupJob,
  FrontXoMetadataBackupJob,
  FrontXoMirrorBackupJob,
  FrontXoVmBackupJob,
} from '@/modules/backup-job/remote-resources/use-xo-backup-job-collection.ts'
import {
  formatContextExpressionQuery,
  POOL_EXPRESSION_KEY,
  VM_EXPRESSION_KEY,
} from '@/modules/backup-job/utils/backup-job-expression-context.util.ts'
import { createBackupJobFormDataSet, createPlanningFormData } from '@/modules/backup-job/utils/backup-job-form-default-data.util.ts'
import type { BackupJobFormDataSet } from '@/modules/backup-job/utils/backup-job-payload.util.ts'
import { hasBackupJobTarget, toBackupJobScope } from '@/modules/backup-job/utils/backup-job-scope.util.ts'
import { type RawBackupJobSettings, toNumber } from '@/modules/backup-job/utils/backup-job-settings.util.ts'
import {
  getBackupJobBackupRepositoryInitialData,
  getBackupJobHealthCheckInitialData,
  getBackupJobStorageRepositoryInitialData,
} from '@/modules/backup-job/utils/backup-job-target-initial-data.util.ts'
import { getBackupJobTransferInitialData } from '@/modules/backup-job/utils/backup-job-transfer-initial-data.util.ts'
import { hasBackupJobSmartModeCriteria } from '@/modules/backup-job/utils/xo-backup-job.util.ts'
import type { FrontXoPool } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import type { FrontXoSchedule } from '@/modules/schedule/remote-resources/use-xo-schedule-collection.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'

function getPlanning(general: RawBackupJobSettings, schedule: FrontXoSchedule): BackupJobFormDataSet['planning'] {
  const planning = createPlanningFormData()
  const timeout = toNumber(general.timeout)

  planning.cron = schedule.cron
  planning.timezone = schedule.timezone ?? (general.timezone as string | undefined) ?? planning.timezone
  planning.timeout = timeout === undefined ? undefined : timeout / 3600e3
  planning.nRetriesVmBackupFailures = toNumber(general.nRetriesVmBackupFailures)
  planning.reportWhen = (general.reportWhen as BackupJobFormDataSet['planning']['reportWhen']) ?? planning.reportWhen
  planning.reportRecipients = (general.reportRecipients as string[] | undefined) ?? []
  planning.hideSuccessfulItems = general.hideSuccessfulItems === true

  return planning
}

function getVmBackupJobFormInitialData(
  backupJob: FrontXoVmBackupJob,
  general: RawBackupJobSettings,
  schedule: RawBackupJobSettings,
  formDataSet: BackupJobFormDataSet
): BackupJobFormDataSet {
  const vms = toBackupJobScope<FrontXoVm['id']>(backupJob.vms, VM_EXPRESSION_KEY)
  const hasSmartModeCriteria = hasBackupJobSmartModeCriteria(backupJob.vms)
  const storageTargets: BackupJobStorageTarget[] = []

  if (hasBackupJobTarget(backupJob.remotes)) {
    storageTargets.push('backup-repository')
  }

  if (hasBackupJobTarget(backupJob.srs)) {
    storageTargets.push('storage-repository')
  }

  Object.assign(formDataSet.source, {
    dataSource: 'vm',
    mode: backupJob.mode,
    scopeType: hasSmartModeCriteria ? 'smart' : vms.scopeType,
    vmIds: vms.ids,
    vmFilter: vms.filter,
    smartModeVms: hasSmartModeCriteria ? backupJob.vms : undefined,
  })

  formDataSet.transfer = getBackupJobTransferInitialData(backupJob, general, schedule)

  formDataSet.target = {
    storageTargets,
    backupRepository: {
      ...getBackupJobBackupRepositoryInitialData(backupJob, general, schedule),
      targetProxy: backupJob.proxy,
    },
    storageRepository: getBackupJobStorageRepositoryInitialData(backupJob, general, schedule),
    healthCheck: getBackupJobHealthCheckInitialData(general, schedule),
  }

  return formDataSet
}

function getMirrorBackupJobFormInitialData(
  backupJob: FrontXoMirrorBackupJob,
  general: RawBackupJobSettings,
  schedule: RawBackupJobSettings,
  formDataSet: BackupJobFormDataSet
): BackupJobFormDataSet {
  const vmIds = backupJob.filter?.vm.uuid.__or ?? []
  const vmFilter = typeof schedule.vmFilter === 'string' ? schedule.vmFilter : undefined

  Object.assign(formDataSet.source, {
    dataSource: 'mirror',
    mode: backupJob.mode,
    proxy: backupJob.proxy,
    sourceBackupRepository: backupJob.sourceRemote,
    scopeType: vmIds.length > 0 ? 'manual' : vmFilter !== undefined ? 'smart' : 'all',
    vmIds,
    vmFilter: vmFilter === undefined ? '' : formatContextExpressionQuery(VM_EXPRESSION_KEY, vmFilter),
  })

  formDataSet.transfer = getBackupJobTransferInitialData(backupJob, general, schedule)

  formDataSet.target = {
    ...formDataSet.target,
    backupRepository: getBackupJobBackupRepositoryInitialData(backupJob, general, schedule),
    healthCheck: getBackupJobHealthCheckInitialData(general, schedule),
  }

  return formDataSet
}

function getMetadataBackupJobFormInitialData(
  backupJob: FrontXoMetadataBackupJob,
  general: RawBackupJobSettings,
  schedule: RawBackupJobSettings,
  formDataSet: BackupJobFormDataSet
): BackupJobFormDataSet {
  const pools = toBackupJobScope<FrontXoPool['id']>(backupJob.pools, POOL_EXPRESSION_KEY)

  Object.assign(formDataSet.source, {
    dataSource: 'metadata',
    saveXoConfig: backupJob.xoMetadata === true,
    savePoolsMetadata: hasBackupJobTarget(backupJob.pools),
    scopeType: pools.scopeType,
    poolIds: pools.ids,
    poolFilter: pools.filter,
  })

  formDataSet.target.backupRepository = {
    ...getBackupJobBackupRepositoryInitialData(backupJob, general, schedule),
    targetProxy: backupJob.proxy,
    exportRetention: toNumber(schedule.retentionXoMetadata) ?? toNumber(schedule.retentionPoolMetadata),
  }

  return formDataSet
}

export function getBackupJobFormInitialData(
  backupJob: FrontAnyXoBackupJob,
  schedule: FrontXoSchedule
): BackupJobFormDataSet {
  const general: RawBackupJobSettings = backupJob.settings[''] ?? {}
  const scheduleSettings: RawBackupJobSettings = backupJob.settings[schedule.id] ?? {}

  const formDataSet = createBackupJobFormDataSet()

  Object.assign(formDataSet.source, { name: backupJob.name ?? '', enabled: schedule.enabled })
  formDataSet.planning = getPlanning(general, schedule)

  switch (backupJob.type) {
    case 'mirrorBackup':
      return getMirrorBackupJobFormInitialData(backupJob, general, scheduleSettings, formDataSet)
    case 'metadataBackup':
      return getMetadataBackupJobFormInitialData(backupJob, general, scheduleSettings, formDataSet)
    default:
      return getVmBackupJobFormInitialData(backupJob, general, scheduleSettings, formDataSet)
  }
}
