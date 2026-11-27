import type { BackupLogTask } from '@/modules/backup-log/composables/use-xo-backup-log-utils.composable.ts'
import type { FrontXoBackupLog } from '@/modules/backup-log/remote-resources/use-xo-backup-log-collection.ts'
import type { XoSchedule } from '@vates/types'

/**
 * Builds a fully-populated `FrontXoBackupLog` for use in tests. Pass `overrides` to
 * tweak only the fields relevant to the case under test.
 */
export function createBackupLog(overrides: Partial<FrontXoBackupLog> = {}): FrontXoBackupLog {
  return {
    id: 'backup-log-123' as FrontXoBackupLog['id'],
    jobId: 'backup-job-456' as NonNullable<FrontXoBackupLog['jobId']>,
    scheduleId: 'schedule-789' as XoSchedule['id'],
    status: 'success',
    start: 1_700_000_000_000,
    end: 1_700_000_014_000,
    tasks: [],
    result: undefined,
    ...overrides,
  }
}

export function createBackupLogTask(overrides: Partial<BackupLogTask> = {}): BackupLogTask {
  return {
    id: 'task-123' as BackupLogTask['id'],
    properties: {},
    start: 1_700_000_000_000,
    status: 'success',
    ...overrides,
  }
}

export function createBackupLogVmTask(vmId: string, tasks: BackupLogTask[] = []): BackupLogTask {
  return createBackupLogTask({ message: 'backup VM', data: { type: 'VM', id: vmId }, tasks })
}

export function createBackupLogSrTask(srId: string): BackupLogTask {
  return createBackupLogTask({ message: 'export', data: { type: 'SR', id: srId } })
}

export function createBackupLogBrTask(brId: string): BackupLogTask {
  return createBackupLogTask({ data: { type: 'remote', id: brId } })
}

export function createBackupLogExportTask(tasks: BackupLogTask[]): BackupLogTask {
  return createBackupLogTask({ message: 'export', tasks })
}

export function createBackupLogTransferTask({
  size,
  start = 1_700_000_000_000,
  end = start + 1_000,
  status = 'success',
}: {
  size: number
  start?: number
  end?: number
  status?: BackupLogTask['status']
}): BackupLogTask {
  return createBackupLogTask({ message: 'transfer', result: { size }, start, end, status })
}
