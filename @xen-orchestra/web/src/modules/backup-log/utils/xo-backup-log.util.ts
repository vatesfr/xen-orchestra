import type { FrontXoBackupLog } from '@/modules/backup-log/remote-resources/use-xo-backup-log-collection.ts'
import type { FrontXoBackupRepository } from '@/modules/backup-repository/remote-resources/use-xo-backup-repository-collection.ts'
import type { FrontXoSr } from '@/modules/storage-repository/remote-resources/use-xo-sr-collection.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import type { XoTask } from '@vates/types'

export function getBackupLogVmTasks(backupLog: FrontXoBackupLog) {
  return (backupLog.tasks ?? []).filter(task => task.data?.type === 'VM')
}

export function getBackupLogVmIds(backupLog: FrontXoBackupLog) {
  return getBackupLogVmTasks(backupLog).map(vmTask => vmTask.data?.id as FrontXoVm['id'])
}

export function getBackupLogSrIds(backupLog: FrontXoBackupLog) {
  return [
    ...new Set(
      getBackupLogVmTasks(backupLog)
        .flatMap(vmTask => vmTask.tasks ?? [])
        .flatMap(task => (task.data?.type === 'SR' ? [task.data.id as FrontXoSr['id']] : []))
    ),
  ]
}

function findTaskErrorRecursively(tasks: XoTask[]): XoTask['result'] {
  for (const task of tasks) {
    if (task.status !== 'success' && task.status !== 'pending' && task.result !== undefined) {
      return task.result
    }

    const subTaskError = findTaskErrorRecursively(task.tasks ?? [])

    if (subTaskError !== undefined) {
      return subTaskError
    }
  }

  return undefined
}

export function getBackupLogError(backupLog: FrontXoBackupLog): XoTask['result'] {
  switch (backupLog.status) {
    case 'success':
    case 'pending':
      return undefined
    default:
      return (backupLog.result as XoTask['result']) ?? findTaskErrorRecursively(backupLog.tasks ?? [])
  }
}

export type BackupLogErrorContext = {
  vmId?: FrontXoVm['id']
  srId?: FrontXoSr['id']
  brId?: FrontXoBackupRepository['id']
}

function getErrorContext(data: XoTask['data']): BackupLogErrorContext {
  switch (data?.type) {
    case 'VM':
      return { vmId: data.id as FrontXoVm['id'] }
    case 'SR':
      return { srId: data.id as FrontXoSr['id'] }
    case 'remote':
      return { brId: data.id as FrontXoBackupRepository['id'] }
    default:
      return {}
  }
}

function findTaskErrorContextRecursively(
  tasks: XoTask[],
  parentContext: BackupLogErrorContext
): BackupLogErrorContext | undefined {
  for (const task of tasks) {
    const context = { ...parentContext, ...getErrorContext(task.data) }

    if (task.status !== 'success' && task.status !== 'pending' && task.result !== undefined) {
      return context
    }

    const subTaskContext = findTaskErrorContextRecursively(task.tasks ?? [], context)

    if (subTaskContext !== undefined) {
      return subTaskContext
    }
  }

  return undefined
}

export function getBackupLogErrorContext(backupLog: FrontXoBackupLog): BackupLogErrorContext {
  if (backupLog.status === 'success' || backupLog.status === 'pending') {
    return {}
  }

  if (backupLog.result !== undefined) {
    const { errors } = backupLog.result as { errors?: Record<string, { data?: XoTask['data'] }> }
    const [firstError] = Object.values(errors ?? {})

    return getErrorContext(firstError?.data)
  }

  return findTaskErrorContextRecursively(backupLog.tasks ?? [], {}) ?? {}
}
