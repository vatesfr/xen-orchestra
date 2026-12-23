import type { FrontXoHost } from '@/modules/host/remote-resources/use-xo-host-collection.ts'
import type { FrontXoPool } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import type { FrontXoVdi } from '@/modules/vdi/remote-resources/use-xo-vdi-collection.ts'
import { useXoVmCreateJob } from '@/modules/vm/jobs/xo-vm-create.job.ts'
import { createHost } from '@/test/create-host.ts'
import { createPool, OTHER_POOL_ID, UNKNOWN_POOL_ID } from '@/test/create-pool.ts'
import { createPrivilege } from '@/test/create-privilege.ts'
import { createVdi } from '@/test/create-vdi.ts'
import { createVmTemplate } from '@/test/create-vm-template.ts'
import { mockXoCollections, xoCollectionsMock } from '@/test/mock-xo-collections.ts'
import { currentUserMock } from '@/test/mock-xo-current-user.ts'
import { mockXoTaskUtils, taskUtilsMock } from '@/test/mock-xo-task-utils.ts'
import { mockXoVmDeviceCollections, vmDeviceCollectionsMock } from '@/test/mock-xo-vm-device-collections.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { ref } from 'vue'

mockXoCollections('pool', 'host', 'vmTemplate')

mockXoVmDeviceCollections('vdi')

mockXoTaskUtils()

const POOL = createPool()

const TEMPLATE = createVmTemplate({ $pool: POOL.id })

const ISO = createVdi({ $pool: POOL.id })

const AFFINITY_HOST = createHost({ $pool: POOL.id })

const createVmOnPoolPrivilege = createPrivilege({ resource: 'pool', action: 'create:vm' })

const instantiateTemplatePrivilege = createPrivilege({ resource: 'vm-template', action: 'instantiate' })

type CreateJobOptions = {
  name?: string
  poolId?: FrontXoPool['id']
  isoId?: FrontXoVdi['id']
  affinityHostId?: FrontXoHost['id']
}

function mountCreateJob({ name = 'New VM', poolId = POOL.id, isoId, affinityHostId }: CreateJobOptions = {}) {
  xoCollectionsMock.pools.value = [POOL]
  xoCollectionsMock.templates.value = [TEMPLATE]
  xoCollectionsMock.hosts.value = [AFFINITY_HOST]
  vmDeviceCollectionsMock.vdis.value = [ISO]

  const payload = ref({
    poolId,
    template: TEMPLATE.uuid,
    name_label: name,
    affinity: affinityHostId,
    install: isoId === undefined ? undefined : { method: 'cdrom' as const, repository: isoId },
  })

  return mountComposable(() => useXoVmCreateJob([payload])).wrapper.vm
}

beforeEach(() => {
  xoCollectionsMock.reset()
  vmDeviceCollectionsMock.reset()
  taskUtilsMock.reset()
})

describe('isRestricted', () => {
  it('is set for a user without the privilege to create a VM on the pool', () => {
    currentUserMock.setAdmin(false)

    const job = mountCreateJob()

    expect(job.isRestricted).toBe(true)
    expect(job.canRun).toBe(false)
  })

  it('is not set for a user with the privileges to create a VM on the pool from the template', () => {
    currentUserMock.setAdmin(false)
    currentUserMock.privileges.value = [
      createPrivilege({ resource: 'pool', action: 'create:vm', selector: `id:${POOL.id}` }),
      instantiateTemplatePrivilege,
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

  it('is set for a user who cannot instantiate the template', () => {
    currentUserMock.logInUser([createVmOnPoolPrivilege])

    const job = mountCreateJob()

    expect(job.isRestricted).toBe(true)
    expect(job.canRun).toBe(false)
  })

  it('is set for a user who cannot boot a VM on the ISO', () => {
    currentUserMock.logInUser([createVmOnPoolPrivilege, instantiateTemplatePrivilege])

    const job = mountCreateJob({ isoId: ISO.id })

    expect(job.isRestricted).toBe(true)
    expect(job.canRun).toBe(false)
  })

  it('is not set for a user who can boot a VM on the ISO', () => {
    currentUserMock.logInUser([
      createVmOnPoolPrivilege,
      instantiateTemplatePrivilege,
      createPrivilege({ resource: 'vdi', action: 'boot' }),
    ])

    const job = mountCreateJob({ isoId: ISO.id })

    expect(job.isRestricted).toBe(false)
    expect(job.canRun).toBe(true)
  })

  it('is set for a user who cannot run a VM on the affinity host', () => {
    currentUserMock.logInUser([createVmOnPoolPrivilege, instantiateTemplatePrivilege])

    const job = mountCreateJob({ affinityHostId: AFFINITY_HOST.id })

    expect(job.isRestricted).toBe(true)
    expect(job.canRun).toBe(false)
  })

  it('is not set for a user who can run a VM on the affinity host', () => {
    currentUserMock.logInUser([
      createVmOnPoolPrivilege,
      instantiateTemplatePrivilege,
      createPrivilege({ resource: 'host', action: 'allow-vm' }),
    ])

    const job = mountCreateJob({ affinityHostId: AFFINITY_HOST.id })

    expect(job.isRestricted).toBe(false)
    expect(job.canRun).toBe(true)
  })

  it('is set even while the VM has no name', () => {
    currentUserMock.setAdmin(false)

    const job = mountCreateJob({ name: '' })

    expect(job.isRestricted).toBe(true)
    expect(job.canRun).toBe(false)
  })
})
