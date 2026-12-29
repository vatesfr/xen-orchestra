import type { FrontXoHost } from '@/modules/host/remote-resources/use-xo-host-collection.ts'
import { type PoolAddHostPayload, useXoPoolAddHostJob } from '@/modules/pool/jobs/xo-pool-add-host.job.ts'
import type { FrontXoPool } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import { fetchPost } from '@/shared/utils/fetch.util.ts'
import { createHost } from '@/test/create-host.ts'
import { createPool, OTHER_POOL_ID } from '@/test/create-pool.ts'
import { createPrivilege } from '@/test/create-privilege.ts'
import { t } from '@/test/i18n.ts'
import { expectJobRunning } from '@/test/job-running.ts'
import { mockXoCollections, xoCollectionsMock } from '@/test/mock-xo-collections.ts'
import { currentUserMock } from '@/test/mock-xo-current-user.ts'
import { mockXoTaskUtils, taskUtilsMock } from '@/test/mock-xo-task-utils.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { mockedExport } from '@/test/spy-on-module.ts'

const post = mockedExport(fetchPost)

const { monitorTask } = taskUtilsMock

mockXoCollections('host')

// The task collection would open an SSE subscription
mockXoTaskUtils()

const POOL = createPool()

const HOST = createHost({ id: 'host-1' as FrontXoHost['id'] })

const PAYLOAD: PoolAddHostPayload = {
  hostId: HOST.id,
}

const POOL_ADD_HOST_PRIVILEGE = createPrivilege({ resource: 'pool', action: 'add-host' })

beforeEach(() => {
  vi.restoreAllMocks()
  taskUtilsMock.reset()
  xoCollectionsMock.reset()
  xoCollectionsMock.hosts.value = [HOST]

  post.mockResolvedValue({ taskId: 'task-1' })
})

function mountAddHostJob(pool: FrontXoPool | undefined, payload: PoolAddHostPayload | undefined) {
  return mountComposable(() =>
    useXoPoolAddHostJob(
      () => pool,
      () => payload
    )
  ).wrapper.vm
}

describe('run', () => {
  it('adds the host to the pool and waits for its task', async () => {
    await mountAddHostJob(POOL, PAYLOAD).run()

    expect(post).toHaveBeenCalledWith(`pools/${POOL.id}/actions/add_host`, { host: PAYLOAD.hostId, force: true })
    expect(monitorTask).toHaveBeenCalledWith('task-1')
  })

  it('reports the failure of the task', async () => {
    const error = new Error('Host is not compatible')
    monitorTask.mockRejectedValueOnce(error)

    await expect(mountAddHostJob(POOL, PAYLOAD).run()).rejects.toBe(error)
  })
})

describe('validate', () => {
  it('can run with a payload', () => {
    expect(mountAddHostJob(POOL, PAYLOAD).canRun).toBe(true)
  })

  it('can run before the drawer is confirmed', () => {
    const job = mountAddHostJob(POOL, undefined)

    expect(job.canRun).toBe(true)
    expect(job.errorMessage).toBeUndefined()
  })

  it('cannot run without pool', () => {
    const job = mountAddHostJob(undefined, PAYLOAD)

    expect(job.canRun).toBe(false)
    expect(job.errorMessage).toBe(t('job:arg:pool-id-required'))
  })

  it('cannot run while a host is being added to the pool', () => {
    monitorTask.mockReturnValue(new Promise(() => {}))
    const job = mountAddHostJob(POOL, PAYLOAD)

    expectJobRunning(job, t('job:pool-add-host:in-progress'))
  })
})

describe('isRestricted', () => {
  it('is set before the drawer is confirmed for a user without the privilege to add a host to the pool', () => {
    currentUserMock.setAdmin(false)

    const job = mountAddHostJob(POOL, undefined)

    expect(job.isRestricted).toBe(true)
    expect(job.canRun).toBe(false)
  })

  it('is not set for a user with the privileges to add the host to the pool', () => {
    currentUserMock.setAdmin(false)
    currentUserMock.privileges.value = [
      POOL_ADD_HOST_PRIVILEGE,
      createPrivilege({ resource: 'host', action: 'join-pool', selector: `id:${HOST.id}` }),
    ]

    const job = mountAddHostJob(POOL, PAYLOAD)

    expect(job.isRestricted).toBe(false)
    expect(job.canRun).toBe(true)
  })

  it('is set for a user allowed to add a host to another pool only', () => {
    currentUserMock.setAdmin(false)
    currentUserMock.privileges.value = [
      createPrivilege({ resource: 'pool', action: 'add-host', selector: `id:${OTHER_POOL_ID}` }),
      createPrivilege({ resource: 'host', action: 'join-pool' }),
    ]

    const job = mountAddHostJob(POOL, PAYLOAD)

    expect(job.isRestricted).toBe(true)
    expect(job.canRun).toBe(false)
  })

  it('is set for a user who cannot make any host join a pool', () => {
    currentUserMock.setAdmin(false)
    currentUserMock.privileges.value = [POOL_ADD_HOST_PRIVILEGE]

    const job = mountAddHostJob(POOL, undefined)

    expect(job.isRestricted).toBe(true)
    expect(job.canRun).toBe(false)
  })

  it('is set for a user allowed to make another host only join a pool', () => {
    currentUserMock.setAdmin(false)
    currentUserMock.privileges.value = [
      POOL_ADD_HOST_PRIVILEGE,
      createPrivilege({ resource: 'host', action: 'join-pool', selector: 'id:host-2' }),
    ]

    const job = mountAddHostJob(POOL, PAYLOAD)

    expect(job.isRestricted).toBe(true)
    expect(job.canRun).toBe(false)
  })

  it('is not set before the host is chosen when the privilege to join a pool is narrowed to some hosts', () => {
    currentUserMock.setAdmin(false)
    currentUserMock.privileges.value = [
      POOL_ADD_HOST_PRIVILEGE,
      createPrivilege({ resource: 'host', action: 'join-pool', selector: 'id:host-2' }),
    ]

    const job = mountAddHostJob(POOL, undefined)

    expect(job.isRestricted).toBe(false)
    expect(job.canRun).toBe(true)
  })

  it('is not set for a host the collection does not hold yet', () => {
    currentUserMock.setAdmin(false)
    currentUserMock.privileges.value = [
      POOL_ADD_HOST_PRIVILEGE,
      createPrivilege({ resource: 'host', action: 'join-pool', selector: 'id:host-2' }),
    ]
    xoCollectionsMock.hosts.value = []

    const job = mountAddHostJob(POOL, PAYLOAD)

    expect(job.isRestricted).toBe(false)
    expect(job.canRun).toBe(true)
  })

  it('is not set without pool', () => {
    currentUserMock.setAdmin(false)

    const job = mountAddHostJob(undefined, PAYLOAD)

    expect(job.isRestricted).toBe(false)
    expect(job.canRun).toBe(false)
  })
})
