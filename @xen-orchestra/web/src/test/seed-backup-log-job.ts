import type { FrontAnyXoBackupJob } from '@/modules/backup-job/remote-resources/use-xo-backup-job-collection.ts'
import { createBackupLog } from '@/test/create-backup-log.ts'
import { backupJobCollectionMock } from '@/test/mock-xo-backup-job-collection.ts'

/**
 * Sets the job of `createBackupLog()` in the mocked backup job collection of `mock-xo-backup-job-collection.ts`, with
 * only the given fields, so a field left out stays `undefined`; without job, that log has no job.
 */
export function seedBackupLogJob(backupJob: { name: string; type?: string } | undefined) {
  backupJobCollectionMock.backupJobs.value =
    backupJob === undefined ? [] : [{ ...backupJob, id: createBackupLog().jobId } as FrontAnyXoBackupJob]
}
