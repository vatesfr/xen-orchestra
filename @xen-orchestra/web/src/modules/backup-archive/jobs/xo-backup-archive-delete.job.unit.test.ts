import { useXoBackupArchiveDeleteJob } from '@/modules/backup-archive/jobs/xo-backup-archive-delete.job.ts'
import type { FrontXoBackupArchive } from '@/modules/backup-archive/types/xo-backup-archive.type.ts'
import { fetchPost } from '@/shared/utils/fetch.util.ts'
import { createConfigBackupArchive } from '@/test/create-config-backup-archive.ts'
import { createPrivilege } from '@/test/create-privilege.ts'
import { createVmBackupArchive } from '@/test/create-vm-backup-archive.ts'
import { t } from '@/test/i18n.ts'
import { itCannotRun } from '@/test/job-cases.ts'
import { currentUserMock } from '@/test/mock-xo-current-user.ts'
import { answerPostsWithTask, mockXoTaskUtils, taskUtilsMock } from '@/test/mock-xo-task-utils.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { silenceConsoleError } from '@/test/silence-console-error.ts'
import { mockedExport } from '@/test/spy-on-module.ts'

const post = mockedExport(fetchPost)

const { monitorTask } = taskUtilsMock

// The task collection would open an SSE subscription
mockXoTaskUtils()

const DELETE_URL = 'backup-archives/actions/delete'

const vmBackupArchive = createVmBackupArchive()

const configBackupArchive = createConfigBackupArchive()

beforeEach(() => {
  taskUtilsMock.reset()

  answerPostsWithTask(post)
})

function mountDeleteJob(backupArchives: FrontXoBackupArchive[]) {
  return mountComposable(() => useXoBackupArchiveDeleteJob(() => backupArchives)).wrapper.vm
}

describe('run', () => {
  it('deletes every backup archive in a single request, then waits for its task', async () => {
    await mountDeleteJob([vmBackupArchive, configBackupArchive]).run()

    expect(post.mock.calls).toEqual([[DELETE_URL, { ids: [vmBackupArchive.id, configBackupArchive.id] }]])
    expect(monitorTask.mock.calls).toEqual([[`task-of-${DELETE_URL}`]])
  })

  it('reports the result of the task for each backup archive', async () => {
    silenceConsoleError()
    const error = new Error('No such backup archive')
    monitorTask.mockRejectedValueOnce(error)

    const results = await mountDeleteJob([vmBackupArchive, configBackupArchive]).run()

    expect(results).toEqual([
      { status: 'rejected', reason: error },
      { status: 'rejected', reason: error },
    ])
  })
})

describe('validate', () => {
  it('can run with backup archives', () => {
    expect(mountDeleteJob([vmBackupArchive]).canRun).toBe(true)
  })

  itCannotRun([
    {
      name: 'cannot run without backup archive',
      mountJob: () => mountDeleteJob([]),
      errorMessage: t('job:backup-archive-delete:missing-backup-archive'),
    },
  ])
})

describe('isRestricted', () => {
  it('is set for a user without the privilege to delete the backup archives', () => {
    currentUserMock.logInUser()

    const job = mountDeleteJob([vmBackupArchive])

    expect(job.isRestricted).toBe(true)
    expect(job.canRun).toBe(false)
  })

  it('is not set for a user with the privilege to delete the backup archives', () => {
    currentUserMock.logInUser([createPrivilege({ resource: 'backup-archive', action: 'delete' })])

    const job = mountDeleteJob([vmBackupArchive, configBackupArchive])

    expect(job.isRestricted).toBe(false)
    expect(job.canRun).toBe(true)
  })

  it('is set as soon as the user is not allowed to delete one of the backup archives', () => {
    currentUserMock.logInUser([
      createPrivilege({ resource: 'backup-archive', action: 'delete', selector: `id:${vmBackupArchive.id}` }),
    ])

    const job = mountDeleteJob([vmBackupArchive, configBackupArchive])

    expect(job.isRestricted).toBe(true)
    expect(job.canRun).toBe(false)
  })
})
