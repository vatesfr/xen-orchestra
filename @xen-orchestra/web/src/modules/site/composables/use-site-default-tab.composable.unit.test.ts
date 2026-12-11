import { useSiteDefaultTab } from '@/modules/site/composables/use-site-default-tab.composable.ts'
import { currentUserMock, mockXoCurrentUser } from '@/test/mock-xo-current-user.ts'

mockXoCurrentUser()

beforeEach(() => {
  currentUserMock.reset()
})

describe('useSiteDefaultTab', () => {
  it('opens the site on its dashboard for an admin', () => {
    currentUserMock.setAdmin(true)

    expect(useSiteDefaultTab().value).toBe('dashboard')
  })

  it('opens the site on its VMs for a non-admin user', () => {
    currentUserMock.setAdmin(false)

    expect(useSiteDefaultTab().value).toBe('vms')
  })
})
