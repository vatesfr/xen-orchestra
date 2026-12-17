import { useXoPoolResumeRollingUpdateJob } from '@/modules/pool/jobs/xo-pool-resume-rolling-update.job.ts'
import type { FrontXoPool } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import type { RollingUpdateResumeOptions } from '@/modules/pool/utils/rolling-update.util.ts'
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
import type { PoolRollingUpdateRecoveryRun } from '@vates/types'
import { flushPromises } from '@vue/test-utils'
import { ref } from 'vue'

const fetchPostMock = mockedExport(fetchPost)

const { monitorTask: monitorTaskMock } = taskUtilsMock

// The task collection would open an SSE subscription
mockXoTaskUtils()

type JobArgs = {
  options?: RollingUpdateResumeOptions
  rollingUpdateRun?: PoolRollingUpdateRecoveryRun
}

function mountJob(pool: FrontXoPool | undefined, overrides: JobArgs = {}) {
  const { options, rollingUpdateRun } = { rollingUpdateRun: createRollingUpdateRun(), ...overrides }

  const { wrapper } = mountComposable(() =>
    useXoPoolResumeRollingUpdateJob(() => pool, ref(options), ref(rollingUpdateRun))
  )

  return wrapper.vm
}

beforeEach(() => {
  taskUtilsMock.reset()

  answerPostsWithTask(fetchPostMock)
})

describe('validate', () => {
  itCanRun([{ name: 'can run for a pool', mountJob: () => mountJob(createPool()) }])

  itCannotRun([
    {
      name: 'cannot run without pool',
      mountJob: () => mountJob(undefined),
      errorMessage: t('job:pool-resume-rolling-update:missing-pool'),
    },
    {
      name: 'cannot run without run',
      mountJob: () => mountJob(createPool(), { rollingUpdateRun: undefined }),
      errorMessage: t('job:pool-resume-rolling-update:missing-run'),
    },
    {
      name: 'cannot run on a run which succeeded',
      mountJob: () => mountJob(createPool(), { rollingUpdateRun: createRollingUpdateRun({ status: 'succeeded' }) }),
      errorMessage: t('job:pool-resume-rolling-update:not-resumable'),
    },
    {
      name: 'cannot run on a run which is not resumable',
      mountJob: () => mountJob(createPool(), { rollingUpdateRun: createRollingUpdateRun({ resumable: false }) }),
      errorMessage: t('job:pool-resume-rolling-update:not-resumable'),
    },
  ])

  it('reports a resume in progress while its request is pending', async () => {
    fetchPostMock.mockReturnValue(new Promise(() => {}))

    const job = mountJob(createPool())

    void job.run()
    await flushPromises()

    expect(job.canRun).toBe(false)
    expect(job.isRunning).toBe(true)
    expect(job.errorMessage).toBe(t('job:pool-resume-rolling-update:in-progress'))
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
})

describe('run', () => {
  it.each<RollingUpdateResumeOptions>([
    { acceptOperatorChanges: true },
    { bypassBackupCheck: true },
    { acceptOperatorChanges: true, bypassBackupCheck: true },
  ])('posts %o to the resume_rolling_update action, without waiting for the task', async options => {
    const pool = createPool()

    await mountJob(pool, { options }).run()

    expect(fetchPostMock).toHaveBeenCalledWith(`pools/${pool.id}/actions/resume_rolling_update`, options)
    expect(monitorTaskMock).not.toHaveBeenCalled()
  })

  it('posts no body when no option is selected', async () => {
    const pool = createPool()

    await mountJob(pool).run()

    expect(fetchPostMock).toHaveBeenCalledWith(`pools/${pool.id}/actions/resume_rolling_update`, undefined)
  })

  itRejectsWithRequestError('rejects when the request is refused', {
    request: fetchPostMock,
    errorMessage: 'backups are running',
    run: () => mountJob(createPool()).run(),
  })
})
