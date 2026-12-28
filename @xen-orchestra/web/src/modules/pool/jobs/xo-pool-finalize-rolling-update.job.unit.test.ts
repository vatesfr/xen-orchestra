import { useXoPoolFinalizeRollingUpdateJob } from '@/modules/pool/jobs/xo-pool-finalize-rolling-update.job.ts'
import type { FrontXoPool } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import { fetchPost } from '@/shared/utils/fetch.util.ts'
import { createPool } from '@/test/create-pool.ts'
import { createPrivilege } from '@/test/create-privilege.ts'
import { createRollingUpdateRun } from '@/test/create-rolling-update-run.ts'
import { t } from '@/test/i18n.ts'
import { itCanRun, itCannotRun, itRejectsWithRequestError } from '@/test/job-cases.ts'
import { currentUserMock } from '@/test/mock-xo-current-user.ts'
import { answerPostsWithTask, mockXoTaskUtils, taskUtilsMock } from '@/test/mock-xo-task-utils.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { mockedExport } from '@/test/spy-on-module.ts'
import type { PoolRollingUpdateRecovery } from '@vates/types'
import { flushPromises } from '@vue/test-utils'
import { ref } from 'vue'

const fetchPostMock = mockedExport(fetchPost)

const { monitorTask: monitorTaskMock } = taskUtilsMock

// The task collection would open an SSE subscription
mockXoTaskUtils()

const BLOCKED: PoolRollingUpdateRecovery = { status: 'blocked', blockedReason: 'unreadable record' }

const RUN_WITH_RESTORABLE_ITEM = createRollingUpdateRun({
  unrestoredItems: [{ type: 'schedule', id: 'schedule-1', restorable: true }],
})

type JobArgs = {
  force?: boolean
  recovery?: PoolRollingUpdateRecovery
}

function mountJob(pool: FrontXoPool | undefined, overrides: JobArgs = {}) {
  const { force, recovery } = { force: false, recovery: createRollingUpdateRun(), ...overrides }

  const { wrapper } = mountComposable(() => useXoPoolFinalizeRollingUpdateJob(() => pool, ref(force), ref(recovery)))

  return wrapper.vm
}

beforeEach(() => {
  taskUtilsMock.reset()

  answerPostsWithTask(fetchPostMock)
})

describe('validate', () => {
  itCanRun([
    { name: 'can run for a pool', mountJob: () => mountJob(createPool()) },
    {
      name: 'can force the close of a record which cannot be read',
      mountJob: () => mountJob(createPool(), { force: true, recovery: BLOCKED }),
    },
    {
      name: 'can force the close of a run which left restorable items',
      mountJob: () => mountJob(createPool(), { force: true, recovery: RUN_WITH_RESTORABLE_ITEM }),
    },
  ])

  itCannotRun([
    {
      name: 'cannot run without pool',
      mountJob: () => mountJob(undefined),
      errorMessage: t('job:pool-finalize-rolling-update:missing-pool'),
    },
    {
      name: 'cannot run without record',
      mountJob: () => mountJob(createPool(), { recovery: undefined }),
      errorMessage: t('job:pool-finalize-rolling-update:missing-recovery'),
    },
    {
      name: 'cannot run, even forced, while the run is live',
      mountJob: () => mountJob(createPool(), { force: true, recovery: createRollingUpdateRun({ status: 'running' }) }),
      errorMessage: t('job:pool-finalize-rolling-update:run-in-progress'),
    },
    {
      name: 'cannot close without force a record which cannot be read',
      mountJob: () => mountJob(createPool(), { recovery: BLOCKED }),
      errorMessage: t('job:pool-finalize-rolling-update:blocked'),
    },
    {
      name: 'cannot close without force a run which left restorable items',
      mountJob: () => mountJob(createPool(), { recovery: RUN_WITH_RESTORABLE_ITEM }),
      errorMessage: t('job:pool-finalize-rolling-update:items-to-restore'),
    },
  ])

  it('reports a close in progress while its task is not settled', async () => {
    monitorTaskMock.mockReturnValue(new Promise(() => {}))

    const job = mountJob(createPool())

    void job.run()
    await flushPromises()

    expect(job.canRun).toBe(false)
    expect(job.isRunning).toBe(true)
    expect(job.errorMessage).toBe(t('job:pool-finalize-rolling-update:in-progress'))
  })
})

describe('isRestricted', () => {
  it('is set for a user without the privilege to run a rolling update on the pool', () => {
    currentUserMock.logInUser()

    const job = mountJob(createPool())

    expect(job.isRestricted).toBe(true)
    expect(job.canRun).toBe(false)
  })

  it('is not set for a user with the privilege to run a rolling update on the pool', () => {
    currentUserMock.logInUser([createPrivilege({ resource: 'pool', action: 'rolling-update' })])

    const job = mountJob(createPool())

    expect(job.isRestricted).toBe(false)
    expect(job.canRun).toBe(true)
  })

  it('is set for a forced close too', () => {
    currentUserMock.logInUser()

    const job = mountJob(createPool(), { force: true, recovery: BLOCKED })

    expect(job.isRestricted).toBe(true)
    expect(job.canRun).toBe(false)
  })
})

describe('run', () => {
  it.each([true, false])('posts force=%s to the finalize_rolling_update action and waits for the task', async force => {
    const pool = createPool()

    await mountJob(pool, { force }).run()

    expect(fetchPostMock).toHaveBeenCalledWith(`pools/${pool.id}/actions/finalize_rolling_update`, { force })
    expect(monitorTaskMock).toHaveBeenCalledWith(`task-of-pools/${pool.id}/actions/finalize_rolling_update`)
  })

  itRejectsWithRequestError('rejects when the task fails', {
    request: monitorTaskMock,
    errorMessage: 'items are left to restore',
    run: () => mountJob(createPool()).run(),
  })
})
