import { useXoHostShutdownJob } from '@/modules/host/jobs/xo-host-shutdown.job.ts'
import type { FrontXoHost } from '@/modules/host/remote-resources/use-xo-host-collection.ts'
import { createHost } from '@/test/create-host.ts'
import { createPrivilege } from '@/test/create-privilege.ts'
import { currentUserMock } from '@/test/mock-xo-current-user.ts'
import { mockXoTaskUtils, taskUtilsMock } from '@/test/mock-xo-task-utils.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { HOST_POWER_STATE } from '@vates/types'

mockXoTaskUtils()

function mountShutdownJob({
  host = createHost(),
  isEmergencyShutdown,
}: {
  host?: FrontXoHost
  isEmergencyShutdown: boolean
}) {
  return mountComposable(() => useXoHostShutdownJob(() => host, isEmergencyShutdown, {})).wrapper.vm
}

beforeEach(() => {
  taskUtilsMock.reset()
})

describe('isRestricted', () => {
  it.each([false, true])('is set for a user without any privilege on the host (emergency: %s)', isEmergencyShutdown => {
    currentUserMock.setAdmin(false)

    const job = mountShutdownJob({ isEmergencyShutdown })

    expect(job.isRestricted).toBe(true)
    expect(job.canRun).toBe(false)
  })

  it('is not set for a clean shutdown by a user with the privilege to shut the host down cleanly', () => {
    currentUserMock.setAdmin(false)
    currentUserMock.privileges.value = [createPrivilege({ resource: 'host', action: 'shutdown:clean' })]

    const job = mountShutdownJob({ isEmergencyShutdown: false })

    expect(job.isRestricted).toBe(false)
    expect(job.canRun).toBe(true)
  })

  it('is set for an emergency shutdown by a user with the privilege to shut the host down cleanly only', () => {
    currentUserMock.setAdmin(false)
    currentUserMock.privileges.value = [createPrivilege({ resource: 'host', action: 'shutdown:clean' })]

    const job = mountShutdownJob({ isEmergencyShutdown: true })

    expect(job.isRestricted).toBe(true)
    expect(job.canRun).toBe(false)
  })

  it('is not set for an emergency shutdown by a user with the privilege for it', () => {
    currentUserMock.setAdmin(false)
    currentUserMock.privileges.value = [createPrivilege({ resource: 'host', action: 'shutdown:emergency' })]

    const job = mountShutdownJob({ isEmergencyShutdown: true })

    expect(job.isRestricted).toBe(false)
    expect(job.canRun).toBe(true)
  })

  it('is set for a clean shutdown by a user with the privilege for an emergency shutdown only', () => {
    currentUserMock.setAdmin(false)
    currentUserMock.privileges.value = [createPrivilege({ resource: 'host', action: 'shutdown:emergency' })]

    const job = mountShutdownJob({ isEmergencyShutdown: false })

    expect(job.isRestricted).toBe(true)
    expect(job.canRun).toBe(false)
  })

  it('is set even for a host that cannot be shut down in its power state', () => {
    currentUserMock.setAdmin(false)

    const job = mountShutdownJob({
      host: createHost({ power_state: HOST_POWER_STATE.HALTED }),
      isEmergencyShutdown: false,
    })

    expect(job.isRestricted).toBe(true)
    expect(job.canRun).toBe(false)
  })
})
