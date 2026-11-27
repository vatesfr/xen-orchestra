import type { FrontXoHost } from '@/modules/host/remote-resources/use-xo-host-collection.ts'
import { type PoolAddHostPayload, useXoPoolAddHostJob } from '@/modules/pool/jobs/xo-pool-add-host.job.ts'
import type { FrontXoPool } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import { fetchPost } from '@/shared/utils/fetch.util.ts'
import { createPool } from '@/test/create-pool.ts'
import { t } from '@/test/i18n.ts'
import { itCanRun, itCannotRun, itMonitorsTask, itRejectsWithRequestError, itReportsRunning } from '@/test/job-cases.ts'
import { answerPostsWithTask, mockXoTaskUtils, taskUtilsMock } from '@/test/mock-xo-task-utils.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { mockedExport } from '@/test/spy-on-module.ts'

const post = mockedExport(fetchPost)

const { monitorTask } = taskUtilsMock

// The task collection would open an SSE subscription
mockXoTaskUtils()

beforeEach(() => {
  vi.restoreAllMocks()
  taskUtilsMock.reset()

  answerPostsWithTask(post)
})

const POOL = createPool()

const PAYLOAD: PoolAddHostPayload = {
  hostId: 'host-1' as FrontXoHost['id'],
}

function mountAddHostJob(pool: FrontXoPool | undefined, payload: PoolAddHostPayload | undefined) {
  return mountComposable(() =>
    useXoPoolAddHostJob(
      () => pool,
      () => payload
    )
  ).wrapper.vm
}

describe('run', () => {
  itMonitorsTask(post, [
    {
      name: 'adds the host to the pool and waits for its task',
      url: `pools/${POOL.id}/actions/add_host`,
      body: { host: PAYLOAD.hostId, force: true },
      run: () => mountAddHostJob(POOL, PAYLOAD).run(),
    },
  ])

  itRejectsWithRequestError('reports the failure of the task', {
    request: monitorTask,
    errorMessage: 'Host is not compatible',
    run: () => mountAddHostJob(POOL, PAYLOAD).run(),
  })
})

describe('validate', () => {
  itCanRun([
    { name: 'can run with a payload', mountJob: () => mountAddHostJob(POOL, PAYLOAD) },
    { name: 'can run before the drawer is confirmed', mountJob: () => mountAddHostJob(POOL, undefined) },
  ])

  itCannotRun([
    {
      name: 'cannot run without pool',
      mountJob: () => mountAddHostJob(undefined, PAYLOAD),
      errorMessage: t('job:arg:pool-id-required'),
    },
  ])

  itReportsRunning([
    {
      name: 'cannot run while a host is being added to the pool',
      request: monitorTask,
      mountJob: () => mountAddHostJob(POOL, PAYLOAD),
      errorMessage: t('job:pool-add-host:in-progress'),
    },
  ])
})
