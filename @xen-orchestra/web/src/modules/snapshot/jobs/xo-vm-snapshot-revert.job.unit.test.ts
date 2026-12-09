import { useXoVmSnapshotRevertJob } from '@/modules/snapshot/jobs/xo-vm-snapshot-revert.job.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { createPrivilege } from '@/test/create-privilege.ts'
import { createVmSnapshot } from '@/test/create-vm-snapshot.ts'
import { createVm } from '@/test/create-vm.ts'
import { currentUserMock } from '@/test/mock-xo-current-user.ts'
import { mockXoTaskUtils, taskUtilsMock } from '@/test/mock-xo-task-utils.ts'
import { mockXoVmCollection, vmCollectionMock } from '@/test/mock-xo-vm-collection.ts'
import { mountComposable } from '@/test/mount-composable.ts'

mockXoVmCollection()

mockXoTaskUtils()

const VM = createVm({ name_label: 'Staging' })

const SNAPSHOT = createVmSnapshot({ $snapshot_of: VM.id })

function mountRevertJob({ vms = [VM], snapshotBefore = false }: { vms?: FrontXoVm[]; snapshotBefore?: boolean } = {}) {
  vmCollectionMock.vms.value = vms

  return mountComposable(() => useXoVmSnapshotRevertJob(SNAPSHOT, snapshotBefore)).wrapper.vm
}

beforeEach(() => {
  vmCollectionMock.reset()
  taskUtilsMock.reset()
})

describe('isRestricted', () => {
  it('is set for a user without the privilege to revert the VM of the snapshot', () => {
    currentUserMock.setAdmin(false)

    const job = mountRevertJob()

    expect(job.isRestricted).toBe(true)
    expect(job.canRun).toBe(false)
  })

  it('is not set for a user with the privilege to revert the VM of the snapshot', () => {
    currentUserMock.setAdmin(false)
    currentUserMock.privileges.value = [
      createPrivilege({ resource: 'vm', action: 'revert-snapshot', selector: `id:${VM.id}` }),
    ]

    const job = mountRevertJob()

    expect(job.isRestricted).toBe(false)
    expect(job.canRun).toBe(true)
  })

  it('is set when the privilege to revert VMs is narrowed to VMs of another name', () => {
    currentUserMock.setAdmin(false)
    currentUserMock.privileges.value = [
      createPrivilege({ resource: 'vm', action: 'revert-snapshot', selector: 'name_label:Prod' }),
    ]

    const job = mountRevertJob()

    expect(job.isRestricted).toBe(true)
    expect(job.canRun).toBe(false)
  })

  it('is set for a user whose privileges are on the snapshot only, the route checking the VM', () => {
    currentUserMock.setAdmin(false)
    currentUserMock.privileges.value = [createPrivilege({ resource: 'vm-snapshot', action: '*' })]

    const job = mountRevertJob()

    expect(job.isRestricted).toBe(true)
    expect(job.canRun).toBe(false)
  })

  it('leaves the snapshot taken before the revert to the server, the option being chosen in the modal', () => {
    currentUserMock.setAdmin(false)
    currentUserMock.privileges.value = [createPrivilege({ resource: 'vm', action: 'revert-snapshot' })]

    const job = mountRevertJob({ snapshotBefore: true })

    expect(job.isRestricted).toBe(false)
    expect(job.canRun).toBe(true)
  })

  it('is not set for a VM the collection does not hold yet', () => {
    currentUserMock.setAdmin(false)

    const job = mountRevertJob({ vms: [] })

    expect(job.isRestricted).toBe(false)
    expect(job.canRun).toBe(true)
  })
})
