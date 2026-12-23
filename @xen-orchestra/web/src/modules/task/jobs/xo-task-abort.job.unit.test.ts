import { useXoTaskAbortJob } from '@/modules/task/jobs/xo-task-abort.job.ts'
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

const createRun = (type: string, overrides: Partial<FrontXoTask> = {}) =>
  createTask({ id: 'run-1' as FrontXoTask['id'], properties: { name: 'backup run', type }, ...overrides })

function mountAbortJob(task: FrontXoTask | undefined) {
  return mountComposable(() => useXoTaskAbortJob(task)).wrapper.vm
}

describe('run', () => {
  it('aborts the task and waits for the answer, without body', async () => {
    await mountAbortJob(createRun('backup')).run()

    expect(post.mock.calls).toEqual([['tasks/run-1/actions/abort?sync=true']])
  })

  it('rejects with the error of a refused abort', async () => {
    const error = createApiError(403, { error: 'forbidden operation: abort' })
    post.mockRejectedValue(error)

    await expect(mountAbortJob(createRun('backup')).run()).rejects.toBe(error)
  })
})

describe('validate', () => {
  itCanRun([
    { name: 'can run on a running VM backup run', mountJob: () => mountAbortJob(createRun('backup')) },
    { name: 'can run on a running mirror backup run', mountJob: () => mountAbortJob(createRun('mirrorBackup')) },
  ])

  itCannotRun([
    {
      name: 'cannot run without a task',
      mountJob: () => mountAbortJob(undefined),
      errorMessage: t('job:task-abort:missing-task'),
    },
    {
      name: 'cannot run on a metadata backup run',
      mountJob: () => mountAbortJob(createRun('metadataBackup')),
      errorMessage: t('job:task-abort:not-abortable'),
    },
    {
      name: 'cannot run on a task that is not a backup run',
      mountJob: () => mountAbortJob(createTask({ properties: { name: 'backup VM' } })),
      errorMessage: t('job:task-abort:not-abortable'),
    },
    {
      name: 'cannot run on an ended run',
      mountJob: () => mountAbortJob(createRun('backup', { status: 'interrupted', end: 1 })),
      errorMessage: t('job:task-abort:ended'),
    },
    {
      name: 'cannot run once the abort is requested',
      mountJob: () => mountAbortJob(createRun('backup', { abortionRequestedAt: 1 })),
      errorMessage: t('job:task-abort:requested'),
    },
  ])

  it('cannot run while the abort is sent', () => {
    post.mockReturnValue(new Promise(() => {}))

    expectJobRunning(mountAbortJob(createRun('backup')), t('job:task-abort:in-progress'))
  })
})

describe('isRestricted', () => {
  it('is set for a user without the privilege to abort the task', () => {
    currentUserMock.logInUser()

    const job = mountAbortJob(createRun('backup'))

    expect(job.isRestricted).toBe(true)
    expect(job.canRun).toBe(false)
  })

  it('is not set for a user with the privilege to abort the task', () => {
    currentUserMock.logInUser([createPrivilege({ resource: 'task', action: 'abort' })])

    const job = mountAbortJob(createRun('backup'))

    expect(job.isRestricted).toBe(false)
    expect(job.canRun).toBe(true)
  })

  it('is set before the state of the task is checked', () => {
    currentUserMock.logInUser()

    const job = mountAbortJob(createRun('backup', { status: 'interrupted', end: 1 }))

    expect(job.isRestricted).toBe(true)
    expect(job.errorMessage).toBe(t('permission-required'))
  })
})
