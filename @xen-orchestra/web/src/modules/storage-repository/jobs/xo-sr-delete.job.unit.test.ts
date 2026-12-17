import { useXoSrDeleteJob } from '@/modules/storage-repository/jobs/xo-sr-delete.job.ts'
import type { FrontXoSr } from '@/modules/storage-repository/remote-resources/use-xo-sr-collection.ts'
import { createPrivilege } from '@/test/create-privilege.ts'
import { createSr } from '@/test/create-sr.ts'
import { currentUserMock } from '@/test/mock-xo-current-user.ts'
import { mountComposable } from '@/test/mount-composable.ts'

const SR = createSr()

const OTHER_SR = createSr({ id: 'sr-other' as FrontXoSr['id'] })

function mountDeleteJob(srs: FrontXoSr[] = [SR]) {
  return mountComposable(() => useXoSrDeleteJob(() => srs)).wrapper.vm
}

describe('isRestricted', () => {
  it('is set for a user without the privilege to delete the SR', () => {
    currentUserMock.setAdmin(false)

    const job = mountDeleteJob()

    expect(job.isRestricted).toBe(true)
    expect(job.canRun).toBe(false)
  })

  it('is not set for a user with the privilege to delete the SR', () => {
    currentUserMock.setAdmin(false)
    currentUserMock.privileges.value = [createPrivilege({ resource: 'sr', action: 'delete' })]

    const job = mountDeleteJob()

    expect(job.isRestricted).toBe(false)
    expect(job.canRun).toBe(true)
  })

  it('is set as soon as the user is not allowed to delete one of the SRs', () => {
    currentUserMock.setAdmin(false)
    currentUserMock.privileges.value = [createPrivilege({ resource: 'sr', action: 'delete', selector: `id:${SR.id}` })]

    const job = mountDeleteJob([SR, OTHER_SR])

    expect(job.isRestricted).toBe(true)
    expect(job.canRun).toBe(false)
  })

  it('is not set without any SR to delete', () => {
    currentUserMock.setAdmin(false)

    const job = mountDeleteJob([])

    expect(job.isRestricted).toBe(false)
    expect(job.canRun).toBe(false)
  })
})
