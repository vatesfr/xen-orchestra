import { useXoVdiDeleteJob } from '@/modules/vdi/jobs/xo-vdi-delete.job.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { createPrivilege } from '@/test/create-privilege.ts'
import { createVdi } from '@/test/create-vdi.ts'
import { createVm } from '@/test/create-vm.ts'
import { currentUserMock } from '@/test/mock-xo-current-user.ts'
import { mockXoTaskUtils, taskUtilsMock } from '@/test/mock-xo-task-utils.ts'
import { mockXoVmDeviceCollections, vmDeviceCollectionsMock } from '@/test/mock-xo-vm-device-collections.ts'
import { mountComposable } from '@/test/mount-composable.ts'

mockXoTaskUtils()
mockXoVmDeviceCollections('vbd')

function mountDeleteJob(vm: FrontXoVm | undefined) {
  return mountComposable(() =>
    useXoVdiDeleteJob(
      () => [createVdi()],
      () => vm
    )
  ).wrapper.vm
}

beforeEach(() => {
  taskUtilsMock.reset()
  vmDeviceCollectionsMock.reset()
})

describe('canRun', () => {
  it('is set for a VDI whose VM is known', () => {
    const job = mountDeleteJob(createVm())

    expect(job.canRun).toBe(true)
  })

  it('is set for a VDI whose VM is not known', () => {
    const job = mountDeleteJob(undefined)

    expect(job.errorMessage).toBeUndefined()
    expect(job.canRun).toBe(true)
  })
})

describe('isRestricted', () => {
  it('is set for a user without the privilege to delete the VDI, whose VM is not known', () => {
    currentUserMock.setAdmin(false)

    const job = mountDeleteJob(undefined)

    expect(job.isRestricted).toBe(true)
    expect(job.canRun).toBe(false)
  })

  it('is not set for a user with the privilege to delete the VDI', () => {
    currentUserMock.setAdmin(false)
    currentUserMock.privileges.value = [createPrivilege({ resource: 'vdi', action: 'delete' })]

    const job = mountDeleteJob(undefined)

    expect(job.isRestricted).toBe(false)
    expect(job.canRun).toBe(true)
  })
})
