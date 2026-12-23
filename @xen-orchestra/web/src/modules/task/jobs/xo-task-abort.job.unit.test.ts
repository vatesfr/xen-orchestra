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
  createTask({
    id: 'run-1' as FrontXoTask['id'],
    abortable: true,
    properties: { name: 'backup run', type },
    ...overrides,
  })

const createSequence = (overrides: Partial<FrontXoTask> = {}) =>
  createTask({ abortable: true, properties: { name: 'Schedule sequence' }, ...overrides })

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
    { name: 'can run on an abortable task that is not a backup run', mountJob: () => mountAbortJob(createSequence()) },
  ])

  itCannotRun([
    {
      name: 'cannot run without a task',
      mountJob: () => mountAbortJob(undefined),
      errorMessage: t('job:task-abort:missing-task'),
    },
    {
      name: 'cannot run on a backup run that is not abortable',
      mountJob: () => mountAbortJob(createRun('metadataBackup', { abortable: undefined })),
      errorMessage: t('job:task-abort:not-abortable'),
    },
    {
      name: 'cannot run on another task that is not abortable',
      mountJob: () => mountAbortJob(createTask({ properties: { name: 'REST API: abort task' } })),
      errorMessage: t('job:task-abort:not-abortable:task'),
    },
    {
      name: 'cannot run on an ended run, which is no longer abortable',
      mountJob: () => mountAbortJob(createRun('backup', { abortable: undefined, status: 'interrupted', end: 1 })),
      errorMessage: t('job:task-abort:ended'),
    },
    {
      name: 'cannot run once the abort is requested',
      mountJob: () => mountAbortJob(createRun('backup', { abortionRequestedAt: 1 })),
      errorMessage: t('job:task-abort:requested'),
    },
    {
      name: 'cannot run once the abort of another task is requested',
      mountJob: () => mountAbortJob(createSequence({ abortionRequestedAt: 1 })),
      errorMessage: t('job:task-abort:requested:task'),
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
