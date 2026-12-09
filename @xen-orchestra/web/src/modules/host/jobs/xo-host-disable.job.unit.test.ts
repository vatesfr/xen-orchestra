import { useXoHostDisableJob } from '@/modules/host/jobs/xo-host-disable.job.ts'
import type { FrontXoHost } from '@/modules/host/remote-resources/use-xo-host-collection.ts'
import { createHost } from '@/test/create-host.ts'
import { createPrivilege } from '@/test/create-privilege.ts'
import { currentUserMock } from '@/test/mock-xo-current-user.ts'
import { mockXoTaskUtils, taskUtilsMock } from '@/test/mock-xo-task-utils.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { HOST_POWER_STATE } from '@vates/types'

mockXoTaskUtils()

function mountDisableJob({ host = createHost(), evacuate }: { host?: FrontXoHost; evacuate: boolean }) {
  return mountComposable(() => useXoHostDisableJob(() => host, evacuate)).wrapper.vm
}

beforeEach(() => {
  taskUtilsMock.reset()
})

describe('isRestricted', () => {
  it.each([false, true])('is set for a user without any privilege on the host (evacuate: %s)', evacuate => {
    currentUserMock.setAdmin(false)

    const job = mountDisableJob({ evacuate })

    expect(job.isRestricted).toBe(true)
    expect(job.canRun).toBe(false)
  })

  it('is not set when disabling for a user with the privilege to disable the host', () => {
    currentUserMock.setAdmin(false)
    currentUserMock.privileges.value = [createPrivilege({ resource: 'host', action: 'disable' })]

    const job = mountDisableJob({ evacuate: false })

    expect(job.isRestricted).toBe(false)
    expect(job.canRun).toBe(true)
  })

  it('is set when evacuating for a user with the privilege to disable the host only', () => {
    currentUserMock.setAdmin(false)
    currentUserMock.privileges.value = [createPrivilege({ resource: 'host', action: 'disable' })]

    const job = mountDisableJob({ evacuate: true })

    expect(job.isRestricted).toBe(true)
    expect(job.canRun).toBe(false)
  })

  it('is set when evacuating for a user with the privilege to evacuate the host only', () => {
    currentUserMock.setAdmin(false)
    currentUserMock.privileges.value = [createPrivilege({ resource: 'host', action: 'evacuate' })]

    const job = mountDisableJob({ evacuate: true })

    expect(job.isRestricted).toBe(true)
    expect(job.canRun).toBe(false)
  })

  it('is not set when evacuating for a user with the privileges to disable and evacuate the host', () => {
    currentUserMock.setAdmin(false)
    currentUserMock.privileges.value = [
      createPrivilege({ resource: 'host', action: 'disable' }),
      createPrivilege({ resource: 'host', action: 'evacuate' }),
    ]

    const job = mountDisableJob({ evacuate: true })

    expect(job.isRestricted).toBe(false)
    expect(job.canRun).toBe(true)
  })

  it('is not set for a host that cannot be disabled in its power state', () => {
    currentUserMock.setAdmin(false)

    const job = mountDisableJob({ host: createHost({ power_state: HOST_POWER_STATE.HALTED }), evacuate: false })

    expect(job.isRestricted).toBe(false)
    expect(job.canRun).toBe(false)
  })
})
