import { useXoTaskStopCleanupJob } from '@/modules/task/jobs/xo-task-stop-cleanup.job.ts'
import type { FrontXoTask } from '@/modules/task/remote-resources/use-xo-task-collection.ts'
import { fetchPost } from '@/shared/utils/fetch.util.ts'
import { createApiError } from '@/test/create-api-error.ts'
import { createPrivilege } from '@/test/create-privilege.ts'
import { createTask } from '@/test/create-task.ts'
import { t } from '@/test/i18n.ts'
import { itCanRun, itCannotRun } from '@/test/job-cases.ts'
import { expectJobRunning } from '@/test/job-running.ts'
import { currentUserMock } from '@/test/mock-xo-current-user.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { mockedExport } from '@/test/spy-on-module.ts'

const post = mockedExport(fetchPost)

beforeEach(() => {
  post.mockResolvedValue(undefined)
})

const skipRequested = { message: 'cleanup skip requested', data: { type: 'cleanupSkipRequested' } }
const skipFailed = { message: 'cleanup skip failed', data: { type: 'cleanupSkipFailed' } }

const createAbortedRun = (type: string, overrides: Partial<FrontXoTask> = {}) =>
  createTask({
    id: 'run-1' as FrontXoTask['id'],
    abortable: true,
    abortionRequestedAt: 1,
    properties: { name: 'backup run', type },
    ...overrides,
  })

function mountStopCleanupJob(task: FrontXoTask | undefined) {
  return mountComposable(() => useXoTaskStopCleanupJob(task)).wrapper.vm
}

describe('run', () => {
  it('aborts the task with its cleanup skipped and waits for the answer', async () => {
    await mountStopCleanupJob(createAbortedRun('backup')).run()

    expect(post.mock.calls).toEqual([['tasks/run-1/actions/abort?sync=true', { skipCleanup: true }]])
  })

  it('rejects with the error of a refused abort', async () => {
    const error = createApiError(403, { error: 'forbidden operation: abort' })
    post.mockRejectedValue(error)

    await expect(mountStopCleanupJob(createAbortedRun('backup')).run()).rejects.toBe(error)
  })
})

describe('validate', () => {
  itCanRun([
    { name: 'can run on an aborted VM backup run', mountJob: () => mountStopCleanupJob(createAbortedRun('backup')) },
    {
      name: 'can run on an aborted mirror backup run',
      mountJob: () => mountStopCleanupJob(createAbortedRun('mirrorBackup')),
    },
    {
      name: 'can run again once every requested skip failed',
      mountJob: () =>
        mountStopCleanupJob(createAbortedRun('backup', { infos: [skipRequested], warnings: [skipFailed] })),
    },
  ])

  itCannotRun([
    {
      name: 'cannot run without a task',
      mountJob: () => mountStopCleanupJob(undefined),
      errorMessage: t('job:task-stop-cleanup:missing-task'),
    },
    {
      name: 'cannot run on a backup run that is not abortable',
      mountJob: () => mountStopCleanupJob(createAbortedRun('metadataBackup', { abortable: undefined })),
      errorMessage: t('job:task-stop-cleanup:not-abortable'),
    },
    {
      name: 'cannot run on a task that is not a backup run, even abortable',
      mountJob: () =>
        mountStopCleanupJob(
          createTask({ abortable: true, abortionRequestedAt: 1, properties: { name: 'Schedule sequence' } })
        ),
      errorMessage: t('job:task-stop-cleanup:not-abortable'),
    },
    {
      name: 'cannot run on an ended run, which is no longer abortable',
      mountJob: () =>
        mountStopCleanupJob(createAbortedRun('backup', { abortable: undefined, status: 'interrupted', end: 1 })),
      errorMessage: t('job:task-stop-cleanup:ended'),
    },
    {
      name: 'cannot run before the abort is requested',
      mountJob: () => mountStopCleanupJob(createAbortedRun('backup', { abortionRequestedAt: undefined })),
      errorMessage: t('job:task-stop-cleanup:abort-first'),
    },
    {
      name: 'cannot run while a skip is requested',
      mountJob: () => mountStopCleanupJob(createAbortedRun('backup', { infos: [skipRequested] })),
      errorMessage: t('job:task-stop-cleanup:requested'),
    },
  ])

  it('cannot run while the skip is sent', () => {
    post.mockReturnValue(new Promise(() => {}))

    expectJobRunning(mountStopCleanupJob(createAbortedRun('backup')), t('job:task-stop-cleanup:in-progress'))
  })
})

describe('isRestricted', () => {
  it('is set for a user without the privilege to abort the task', () => {
    currentUserMock.logInUser()

    const job = mountStopCleanupJob(createAbortedRun('backup'))

    expect(job.isRestricted).toBe(true)
    expect(job.canRun).toBe(false)
  })

  it('is not set for a user with the privilege to abort the task', () => {
    currentUserMock.logInUser([createPrivilege({ resource: 'task', action: 'abort' })])

    const job = mountStopCleanupJob(createAbortedRun('backup'))

    expect(job.isRestricted).toBe(false)
    expect(job.canRun).toBe(true)
  })

  it('is set before the state of the task is checked', () => {
    currentUserMock.logInUser()

    const job = mountStopCleanupJob(createAbortedRun('backup', { status: 'interrupted', end: 1 }))

    expect(job.isRestricted).toBe(true)
    expect(job.errorMessage).toBe(t('permission-required'))
  })
})
