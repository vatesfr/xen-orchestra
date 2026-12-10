import { type NewNetworkPayload, useXoNetworkCreateJob } from '@/modules/network/jobs/xo-network-create.job.ts'
import { createPool, OTHER_POOL_ID, UNKNOWN_POOL_ID } from '@/test/create-pool.ts'
import { createPrivilege } from '@/test/create-privilege.ts'
import { mockXoCollections, xoCollectionsMock } from '@/test/mock-xo-collections.ts'
import { currentUserMock } from '@/test/mock-xo-current-user.ts'
import { mockXoTaskUtils, taskUtilsMock } from '@/test/mock-xo-task-utils.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import type { XoPif } from '@vates/types'

mockXoCollections('pool')

mockXoTaskUtils()

const POOL = createPool()

const NETWORK_CREATE_PRIVILEGE = createPrivilege({ resource: 'network', action: 'create' })

const PAYLOAD: NewNetworkPayload = {
  poolId: POOL.id,
  name: 'Network',
  pif: 'pif-1' as XoPif['id'],
  vlan: 10,
}

function mountCreateJob(payloads: NewNetworkPayload[] = [PAYLOAD]) {
  xoCollectionsMock.pools.value = [POOL]

  return mountComposable(() => useXoNetworkCreateJob(() => payloads)).wrapper.vm
}

beforeEach(() => {
  xoCollectionsMock.reset()
  taskUtilsMock.reset()
})

describe('isRestricted', () => {
  it('is set for a user without the privilege to create a network on the pool', () => {
    currentUserMock.setAdmin(false)

    const job = mountCreateJob()

    expect(job.isRestricted).toBe(true)
    expect(job.canRun).toBe(false)
  })

  it('is not set for a user with the privileges to create a network on the pool', () => {
    currentUserMock.setAdmin(false)
    currentUserMock.privileges.value = [
      createPrivilege({ resource: 'pool', action: 'create:network', selector: `id:${POOL.id}` }),
      NETWORK_CREATE_PRIVILEGE,
    ]

    const job = mountCreateJob()

    expect(job.isRestricted).toBe(false)
    expect(job.canRun).toBe(true)
  })

  it('is set for a user allowed to create a network on the pool, but not to create networks', () => {
    currentUserMock.setAdmin(false)
    currentUserMock.privileges.value = [
      createPrivilege({ resource: 'pool', action: 'create:network', selector: `id:${POOL.id}` }),
    ]

    const job = mountCreateJob()

    expect(job.isRestricted).toBe(true)
    expect(job.canRun).toBe(false)
  })

  it('is not set when the privilege to create networks is narrowed to some networks', () => {
    currentUserMock.setAdmin(false)
    currentUserMock.privileges.value = [
      createPrivilege({ resource: 'pool', action: 'create:network', selector: `id:${POOL.id}` }),
      createPrivilege({ resource: 'network', action: 'create', selector: 'name_label:Prod' }),
    ]

    const job = mountCreateJob()

    expect(job.isRestricted).toBe(false)
    expect(job.canRun).toBe(true)
  })

  it('is set for a user allowed to create a network on another pool only', () => {
    currentUserMock.setAdmin(false)
    currentUserMock.privileges.value = [
      createPrivilege({ resource: 'pool', action: 'create:network', selector: `id:${OTHER_POOL_ID}` }),
      NETWORK_CREATE_PRIVILEGE,
    ]

    const job = mountCreateJob()

    expect(job.isRestricted).toBe(true)
    expect(job.canRun).toBe(false)
  })

  it('is set when the privilege to create a network is narrowed to pools of another name', () => {
    currentUserMock.setAdmin(false)
    currentUserMock.privileges.value = [
      createPrivilege({ resource: 'pool', action: 'create:network', selector: 'name_label:Prod' }),
      NETWORK_CREATE_PRIVILEGE,
    ]

    const job = mountCreateJob()

    expect(job.isRestricted).toBe(true)
    expect(job.canRun).toBe(false)
  })

  it('is not set for a pool the collection does not hold yet', () => {
    currentUserMock.setAdmin(false)
    currentUserMock.privileges.value = [NETWORK_CREATE_PRIVILEGE]

    const job = mountCreateJob([{ ...PAYLOAD, poolId: UNKNOWN_POOL_ID }])

    expect(job.isRestricted).toBe(false)
    expect(job.canRun).toBe(true)
  })

  it('is not set before the drawer gives its payload', () => {
    currentUserMock.setAdmin(false)

    const job = mountCreateJob([])

    expect(job.isRestricted).toBe(false)
    expect(job.canRun).toBe(false)
  })
})
