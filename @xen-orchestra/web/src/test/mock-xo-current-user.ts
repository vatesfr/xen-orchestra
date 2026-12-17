import type { useXoCurrentUserPrivilegeCollection as realUseXoCurrentUserPrivilegeCollection } from '@/modules/user/remote-resources/use-xo-current-user-privilege-collection.ts'
import type { useXoCurrentUser as realUseXoCurrentUser } from '@/modules/user/remote-resources/use-xo-current-user.ts'
import { createUser } from '@/test/create-user.ts'
import { mockModule } from '@/test/spy-on-module.ts'
import type { XoUser } from '@vates/types'
import type { AnyPrivilege } from '@xen-orchestra/acl'
import { ref } from 'vue'

// Shared state of the mocked current user and of their privileges: a test sets who is logged in, `setup.ts` resets it
export const currentUserMock = {
  currentUser: ref<XoUser | undefined>(createUser({ permission: 'admin' })),
  privileges: ref<AnyPrivilege[]>([]),
  arePrivilegesReady: ref(true),
  hasPrivilegeFetchError: ref(false),
  setAdmin(isAdmin: boolean) {
    this.currentUser.value = createUser({ permission: isAdmin ? 'admin' : 'none' })
  },
  logInUser(privileges: AnyPrivilege[] = []) {
    this.setAdmin(false)
    this.privileges.value = privileges
  },
  reset() {
    this.setAdmin(true)
    this.privileges.value = []
    this.arePrivilegesReady.value = true
    this.hasPrivilegeFetchError.value = false
  },
}

// Mocked with `mockXoCurrentUser()`
export const useXoCurrentUser = (() => ({
  currentUser: currentUserMock.currentUser,
})) as unknown as typeof realUseXoCurrentUser

// Mocked with `mockXoCurrentUser()`
export const useXoCurrentUserPrivilegeCollection = (() => ({
  currentUserPrivileges: currentUserMock.privileges,
  areCurrentUserPrivilegesReady: currentUserMock.arePrivilegesReady,
  hasCurrentUserPrivilegeFetchError: currentUserMock.hasPrivilegeFetchError,
})) as unknown as typeof realUseXoCurrentUserPrivilegeCollection

// Replaces both modules in every test: called by `setup.ts`, for every test file
export function mockXoCurrentUser() {
  mockModule(
    import('@/modules/user/remote-resources/use-xo-current-user.ts'),
    () => import('@/test/mock-xo-current-user.ts')
  )

  mockModule(
    import('@/modules/user/remote-resources/use-xo-current-user-privilege-collection.ts'),
    () => import('@/test/mock-xo-current-user.ts')
  )
}
