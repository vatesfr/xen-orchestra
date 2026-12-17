import type { MissingPatch } from '@/modules/host/remote-resources/use-xo-host-missing-patches-collection.ts'
import { useXoPoolRollingUpdateJob } from '@/modules/pool/jobs/xo-pool-rolling-update.job.ts'
import type { FrontXoPool } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import type { RollingUpdateStartOptions } from '@/modules/pool/utils/rolling-update.util.ts'
import { fetchPost } from '@/shared/utils/fetch.util.ts'
import { createPool } from '@/test/create-pool.ts'
import { createPrivilege } from '@/test/create-privilege.ts'
import { t } from '@/test/i18n.ts'
import { itCanRun, itCannotRun, itRejectsWithRequestError } from '@/test/job-cases.ts'
import { currentUserMock } from '@/test/mock-xo-current-user.ts'
import { answerPostsWithTask, mockXoTaskUtils, taskUtilsMock } from '@/test/mock-xo-task-utils.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { mockedExport } from '@/test/spy-on-module.ts'
import type { PoolRollingUpdatePrecheck } from '@vates/types'
import { flushPromises } from '@vue/test-utils'
import { ref } from 'vue'

const fetchPostMock = mockedExport(fetchPost)

const { monitorTask: monitorTaskMock } = taskUtilsMock

// The task collection would open an SSE subscription
mockXoTaskUtils()

const MISSING_PATCHES: MissingPatch[] = [{ name: 'xapi', version: '25.6.0' }]

type JobArgs = {
  options?: RollingUpdateStartOptions
  checks?: PoolRollingUpdatePrecheck[]
  missingPatches?: MissingPatch[]
}

function mountJob(pool: FrontXoPool | undefined, overrides: JobArgs = {}) {
  const { options, checks, missingPatches } = { checks: [], missingPatches: MISSING_PATCHES, ...overrides }

  const { wrapper } = mountComposable(() =>
    useXoPoolRollingUpdateJob(() => pool, ref(options), ref(checks), ref(missingPatches))
  )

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
      name: 'can run when an option of the start lifts the blocking check',
      mountJob: () =>
        mountJob(createPool(), {
          checks: [{ id: 'pinnedVms', result: 'blocking', liftedBy: 'shutdownPinnedVms', objects: [] }],
        }),
    },
  ])

  itCannotRun([
    {
      name: 'cannot run without pool',
      mountJob: () => mountJob(undefined),
      errorMessage: t('job:pool-rolling-update:missing-pool'),
    },
    {
      name: 'cannot run without missing patch',
      mountJob: () => mountJob(createPool(), { missingPatches: [] }),
      errorMessage: t('job:pool-rolling-update:no-missing-patches'),
    },
    {
      name: 'cannot run while the missing patches are unknown',
      mountJob: () => mountJob(createPool(), { missingPatches: undefined }),
      errorMessage: t('job:pool-rolling-update:missing-patches-unavailable'),
    },
    {
      name: 'cannot run without precheck',
      mountJob: () => mountJob(createPool(), { checks: undefined }),
      errorMessage: t('job:pool-rolling-update:missing-precheck'),
    },
  ])

  it('reports a rolling update in progress while its request is pending', async () => {
    fetchPostMock.mockReturnValue(new Promise(() => {}))

    const job = mountJob(createPool())

    void job.run()
    await flushPromises()

    expect(job.canRun).toBe(false)
    expect(job.isRunning).toBe(true)
    expect(job.errorMessage).toBe(t('job:pool-rolling-update:in-progress'))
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
  it('posts the options to the rolling_update action, without waiting for the task', async () => {
    const pool = createPool()
    const options = { shutdownPinnedVms: true }

    await mountJob(pool, { options }).run()

    expect(fetchPostMock).toHaveBeenCalledWith(`pools/${pool.id}/actions/rolling_update`, options)
    expect(monitorTaskMock).not.toHaveBeenCalled()
  })

  it('posts no body when no option is selected', async () => {
    const pool = createPool()

    await mountJob(pool).run()

    expect(fetchPostMock).toHaveBeenCalledWith(`pools/${pool.id}/actions/rolling_update`, undefined)
  })

  itRejectsWithRequestError('rejects when the request is refused', {
    request: fetchPostMock,
    errorMessage: 'a rolling pool update is already running',
    run: () => mountJob(createPool()).run(),
  })
})
