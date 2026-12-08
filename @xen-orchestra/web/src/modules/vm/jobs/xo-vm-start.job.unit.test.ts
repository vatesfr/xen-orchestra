import { useXoVmStartJob } from '@/modules/vm/jobs/xo-vm-start.job.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { createVm } from '@/test/create-vm.ts'
import { currentUserMock } from '@/test/mock-xo-current-user.ts'
import { mockXoTaskUtils, taskUtilsMock } from '@/test/mock-xo-task-utils.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { VM_POWER_STATE } from '@vates/types'
import { objectOmit } from '@vueuse/core'
import type { AnyPrivilege } from '@xen-orchestra/acl'

mockXoTaskUtils()

const startVmPrivilege: AnyPrivilege = {
  id: 'privilege-1' as AnyPrivilege['id'],
  roleId: 'role-1' as AnyPrivilege['roleId'],
  resource: 'vm',
  action: 'start',
  effect: 'allow',
}

function mountStartJob(vm: FrontXoVm = createVm({ power_state: VM_POWER_STATE.HALTED })) {
  return mountComposable(() => useXoVmStartJob(() => [vm])).wrapper.vm
}

beforeEach(() => {
  taskUtilsMock.reset()
})

describe('isRestricted', () => {
  it('is set for a user without the privilege to start the VM', () => {
    currentUserMock.setAdmin(false)

    const job = mountStartJob()

    expect(job.isRestricted).toBe(true)
    expect(job.canRun).toBe(false)
  })

  it('is not set for a user with the privilege to start the VM', () => {
    currentUserMock.setAdmin(false)
    currentUserMock.privileges.value = [startVmPrivilege]

    const job = mountStartJob()

    expect(job.isRestricted).toBe(false)
    expect(job.canRun).toBe(true)
  })

  it('is set for a VM lacking the field the selector of the privilege reads', () => {
    currentUserMock.setAdmin(false)
    currentUserMock.privileges.value = [{ ...startVmPrivilege, selector: 'creation:user:user-1' }]

    const vmNotCreatedInXo = objectOmit(createVm({ power_state: VM_POWER_STATE.HALTED }), ['creation']) as FrontXoVm

    const job = mountStartJob(vmNotCreatedInXo)

    expect(job.isRestricted).toBe(true)
  })

  it('is not set for a VM that cannot start in its power state', () => {
    currentUserMock.setAdmin(false)

    const job = mountStartJob(createVm({ power_state: VM_POWER_STATE.RUNNING }))

    expect(job.isRestricted).toBe(false)
    expect(job.canRun).toBe(false)
  })
})
