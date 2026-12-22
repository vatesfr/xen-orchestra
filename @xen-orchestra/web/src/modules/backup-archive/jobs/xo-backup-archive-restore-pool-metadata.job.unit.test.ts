import {
  type BackupArchiveRestorePoolMetadataPayload,
  useXoBackupArchiveRestorePoolMetadataJob,
} from '@/modules/backup-archive/jobs/xo-backup-archive-restore-pool-metadata.job.ts'
import type { FrontXoPoolBackupArchive } from '@/modules/backup-archive/remote-resources/use-xo-pool-backup-archive-collection.ts'
import type { FrontXoPool } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import { fetchPost } from '@/shared/utils/fetch.util.ts'
import { createPoolBackupArchive } from '@/test/create-pool-backup-archive.ts'
import { createPool } from '@/test/create-pool.ts'
import { createPrivilege } from '@/test/create-privilege.ts'
import { t } from '@/test/i18n.ts'
import { itCannotRun, itRejectsWithRequestError } from '@/test/job-cases.ts'
import { expectJobRunning } from '@/test/job-running.ts'
import { mockXoCollections, xoCollectionsMock } from '@/test/mock-xo-collections.ts'
import { currentUserMock } from '@/test/mock-xo-current-user.ts'
import { answerPostsWithTask, mockXoTaskUtils, taskUtilsMock } from '@/test/mock-xo-task-utils.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { mockedExport } from '@/test/spy-on-module.ts'
import { reactive } from 'vue'

const post = mockedExport(fetchPost)

const { monitorTask } = taskUtilsMock

mockXoCollections('pool')

// The task collection would open an SSE subscription
mockXoTaskUtils()

const backupArchive = createPoolBackupArchive({
  id: 'br-1/xo-pool-metadata-backups/job-1/pool-1/20250801T080832Z' as FrontXoPoolBackupArchive['id'],
})

const destinationPool = createPool({ id: 'pool-2' as FrontXoPool['id'] })

const otherPool = createPool({ id: 'pool-3' as FrontXoPool['id'] })

const restoreUrl = `backup-archives/${encodeURIComponent(backupArchive.id)}/actions/restore_pool_metadata`

beforeEach(() => {
  taskUtilsMock.reset()
  xoCollectionsMock.reset()
  xoCollectionsMock.pools.value = [destinationPool, otherPool]

  answerPostsWithTask(post)
})

function mountRestorePoolMetadataJob(
  archive: FrontXoPoolBackupArchive | undefined,
  payload?: BackupArchiveRestorePoolMetadataPayload
) {
  return mountComposable(() =>
    useXoBackupArchiveRestorePoolMetadataJob(
      () => archive,
      () => payload
    )
  ).wrapper.vm
}

describe('run', () => {
  it('restores the backup archive on the destination pool, then waits for its task', async () => {
    await mountRestorePoolMetadataJob(backupArchive, { poolId: destinationPool.id }).run()

    expect(post.mock.calls).toEqual([[restoreUrl, { poolId: destinationPool.id }]])
    expect(monitorTask.mock.calls).toEqual([[`task-of-${restoreUrl}`]])
  })

  itRejectsWithRequestError('rejects when the restore fails', {
    request: monitorTask,
    errorMessage: 'Restore failed',
    run: () => mountRestorePoolMetadataJob(backupArchive, { poolId: destinationPool.id }).run(),
  })
})

describe('validate', () => {
  it('can run before a destination pool is chosen', () => {
    expect(mountRestorePoolMetadataJob(backupArchive).canRun).toBe(true)
  })

  itCannotRun([
    {
      name: 'cannot run without backup archive',
      mountJob: () => mountRestorePoolMetadataJob(undefined),
      errorMessage: t('job:backup-archive-restore-pool-metadata:missing-backup-archive'),
    },
  ])

  it('cannot run while the backup archive is being restored, even from a component without destination pool', () => {
    monitorTask.mockReturnValue(new Promise(() => {}))
    const { job, otherJob } = mountComposable(() => ({
      job: reactive(
        useXoBackupArchiveRestorePoolMetadataJob(
          () => backupArchive,
          () => ({ poolId: destinationPool.id })
        )
      ),
      otherJob: reactive(
        useXoBackupArchiveRestorePoolMetadataJob(
          () => backupArchive,
          () => undefined
        )
      ),
    })).wrapper.vm

    expectJobRunning(job, t('job:backup-archive-restore-pool-metadata:in-progress'))
    expect(otherJob.isRunning).toBe(true)
    expect(otherJob.canRun).toBe(false)
  })
})

describe('isRestricted', () => {
  const archivePrivilege = createPrivilege({ resource: 'backup-archive', action: 'restore:pool-metadata' })

  const poolPrivilege = createPrivilege({
    resource: 'pool',
    action: 'restore-metadata',
    selector: `id:${destinationPool.id}`,
  })

  it('is not set for a user allowed to restore the backup archive on a pool', () => {
    currentUserMock.logInUser([archivePrivilege, poolPrivilege])

    expect(mountRestorePoolMetadataJob(backupArchive).isRestricted).toBe(false)
    expect(mountRestorePoolMetadataJob(backupArchive, { poolId: destinationPool.id }).isRestricted).toBe(false)
  })

  it('is set for a user without the privilege to restore the backup archive', () => {
    currentUserMock.logInUser([poolPrivilege])

    expect(mountRestorePoolMetadataJob(backupArchive).isRestricted).toBe(true)
  })

  it('is set for a user without the privilege to restore metadata on any pool', () => {
    currentUserMock.logInUser([archivePrivilege])

    expect(mountRestorePoolMetadataJob(backupArchive).isRestricted).toBe(true)
  })

  it('is set when the chosen pool is not one the user can restore metadata on', () => {
    currentUserMock.logInUser([archivePrivilege, poolPrivilege])

    expect(mountRestorePoolMetadataJob(backupArchive, { poolId: otherPool.id }).isRestricted).toBe(true)
  })
})
