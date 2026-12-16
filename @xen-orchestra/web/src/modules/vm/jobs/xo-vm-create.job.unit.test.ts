import type { FrontXoPool } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import { useXoVmCreateJob } from '@/modules/vm/jobs/xo-vm-create.job.ts'
import { createPool, OTHER_POOL_ID, UNKNOWN_POOL_ID } from '@/test/create-pool.ts'
import { createPrivilege } from '@/test/create-privilege.ts'
import { mockXoCollections, xoCollectionsMock } from '@/test/mock-xo-collections.ts'
import { currentUserMock } from '@/test/mock-xo-current-user.ts'
import { mockXoTaskUtils, taskUtilsMock } from '@/test/mock-xo-task-utils.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import type { XoVmTemplate } from '@vates/types'
import { ref } from 'vue'

mockXoCollections('pool')

mockXoTaskUtils()

const POOL = createPool()

function mountCreateJob({ name = 'New VM', poolId = POOL.id }: { name?: string; poolId?: FrontXoPool['id'] } = {}) {
  xoCollectionsMock.pools.value = [POOL]

  const payload = ref({
    poolId,
    template: 'template-1' as XoVmTemplate['uuid'],
    name_label: name,
  })

  return mountComposable(() => useXoVmCreateJob([payload])).wrapper.vm
}

beforeEach(() => {
  xoCollectionsMock.reset()
  taskUtilsMock.reset()
})

describe('isRestricted', () => {
  it('is set for a user without the privilege to create a VM on the pool', () => {
    currentUserMock.setAdmin(false)

    const job = mountCreateJob()

    expect(job.isRestricted).toBe(true)
    expect(job.canRun).toBe(false)
  })

  it('is not set for a user with the privilege to create a VM on the pool', () => {
    currentUserMock.setAdmin(false)
    currentUserMock.privileges.value = [
      createPrivilege({ resource: 'pool', action: 'create:vm', selector: `id:${POOL.id}` }),
    ]

    const job = mountCreateJob()

    expect(job.isRestricted).toBe(false)
    expect(job.canRun).toBe(true)
  })

  it('is set for a user allowed to create a VM on another pool only', () => {
    currentUserMock.setAdmin(false)
    currentUserMock.privileges.value = [
      createPrivilege({ resource: 'pool', action: 'create:vm', selector: `id:${OTHER_POOL_ID}` }),
    ]

    const job = mountCreateJob()

    expect(job.isRestricted).toBe(true)
    expect(job.canRun).toBe(false)
  })

  it('is set when the privilege to create a VM is narrowed to pools of another name', () => {
    currentUserMock.setAdmin(false)
    currentUserMock.privileges.value = [
      createPrivilege({ resource: 'pool', action: 'create:vm', selector: 'name_label:Prod' }),
    ]

    const job = mountCreateJob()

    expect(job.isRestricted).toBe(true)
    expect(job.canRun).toBe(false)
  })

  it('is not set for a pool the collection does not hold yet', () => {
    currentUserMock.setAdmin(false)

    const job = mountCreateJob({ poolId: UNKNOWN_POOL_ID })

    expect(job.isRestricted).toBe(false)
    expect(job.canRun).toBe(true)
  })

  it('is not set while the VM has no name', () => {
    currentUserMock.setAdmin(false)

    const job = mountCreateJob({ name: '' })

    expect(job.isRestricted).toBe(false)
    expect(job.canRun).toBe(false)
  })
})
