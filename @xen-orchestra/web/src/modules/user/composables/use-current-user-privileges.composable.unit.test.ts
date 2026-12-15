import { useCurrentUserPrivileges } from '@/modules/user/composables/use-current-user-privileges.composable.ts'
import { useXoCurrentUserPrivilegeCollection } from '@/modules/user/remote-resources/use-xo-current-user-privilege-collection.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { createUser } from '@/test/create-user.ts'
import { createVm } from '@/test/create-vm.ts'
import { isRemoteResourceEnabled } from '@/test/is-remote-resource-enabled.ts'
import { currentUserMock, mockXoCurrentUser } from '@/test/mock-xo-current-user.ts'
import { mockedExport } from '@/test/spy-on-module.ts'
import type { XoUser } from '@vates/types'
import type { AnyPrivilege, Privilege } from '@xen-orchestra/acl'

mockXoCurrentUser()

const useXoCurrentUserPrivilegeCollectionMock = mockedExport(useXoCurrentUserPrivilegeCollection)

beforeEach(() => {
  currentUserMock.reset()
})

afterEach(() => {
  vi.restoreAllMocks()
})

function createVmPrivilege(privilege: Pick<Privilege<'vm'>, 'action' | 'effect' | 'selector'>): AnyPrivilege {
  return {
    id: 'privilege-1' as AnyPrivilege['id'],
    roleId: 'role-1' as AnyPrivilege['roleId'],
    resource: 'vm',
    ...privilege,
  }
}

function setupCurrentUserPrivileges({
  currentUser,
  privileges = [],
  arePrivilegesReady = true,
}: {
  currentUser: XoUser | undefined
  privileges?: AnyPrivilege[]
  arePrivilegesReady?: boolean
}) {
  currentUserMock.currentUser.value = currentUser
  currentUserMock.privileges.value = privileges
  currentUserMock.arePrivilegesReady.value = arePrivilegesReady

  return useCurrentUserPrivileges()
}

describe('useCurrentUserPrivileges', () => {
  describe('while the current user is not loaded', () => {
    it('is not ready and allows nothing', () => {
      const { can, isReady } = setupCurrentUserPrivileges({ currentUser: undefined })

      expect(isReady.value).toBe(false)
      expect(can({ resource: 'vm', action: 'start', objects: createVm() })).toBe(false)
    })

    it('does not fetch the privileges', () => {
      setupCurrentUserPrivileges({ currentUser: undefined })

      expect(isRemoteResourceEnabled(useXoCurrentUserPrivilegeCollectionMock)).toBe(false)
    })

    it('is not an admin', () => {
      const { isAdmin } = setupCurrentUserPrivileges({ currentUser: undefined })

      expect(isAdmin.value).toBe(false)
    })
  })

  describe('for an admin', () => {
    it('is an admin', () => {
      const { isAdmin } = setupCurrentUserPrivileges({ currentUser: createUser({ permission: 'admin' }) })

      expect(isAdmin.value).toBe(true)
    })

    it('is ready and allows everything without fetching the privileges', () => {
      const { can, isReady } = setupCurrentUserPrivileges({
        currentUser: createUser({ permission: 'admin' }),
        arePrivilegesReady: false,
      })

      expect(isRemoteResourceEnabled(useXoCurrentUserPrivilegeCollectionMock)).toBe(false)
      expect(isReady.value).toBe(true)
      expect(can({ resource: 'vm', action: 'start', objects: createVm() })).toBe(true)
    })
  })

  describe('for a non-admin user', () => {
    it('is not an admin', () => {
      const { isAdmin } = setupCurrentUserPrivileges({ currentUser: createUser({ permission: 'none' }) })

      expect(isAdmin.value).toBe(false)
    })

    it('fetches the privileges', () => {
      setupCurrentUserPrivileges({ currentUser: createUser({ permission: 'none' }) })

      expect(isRemoteResourceEnabled(useXoCurrentUserPrivilegeCollectionMock)).toBe(true)
    })

    it('allows nothing until the privileges are loaded', () => {
      const { can, isReady } = setupCurrentUserPrivileges({
        currentUser: createUser({ permission: 'none' }),
        privileges: [createVmPrivilege({ action: 'start', effect: 'allow' })],
        arePrivilegesReady: false,
      })

      expect(isReady.value).toBe(false)
      expect(can({ resource: 'vm', action: 'start', objects: createVm() })).toBe(false)

      currentUserMock.arePrivilegesReady.value = true

      expect(isReady.value).toBe(true)
      expect(can({ resource: 'vm', action: 'start', objects: createVm() })).toBe(true)
    })

    it('refuses an action that no privilege grants', () => {
      const { can } = setupCurrentUserPrivileges({
        currentUser: createUser({ permission: 'none' }),
        privileges: [createVmPrivilege({ action: 'start', effect: 'allow' })],
      })

      expect(can({ resource: 'vm', action: 'delete', objects: createVm() })).toBe(false)
    })

    it('only allows the objects matching the selector of the privilege', () => {
      const { can } = setupCurrentUserPrivileges({
        currentUser: createUser({ permission: 'none' }),
        privileges: [createVmPrivilege({ action: 'start', effect: 'allow', selector: 'id:vm-allowed' })],
      })

      const allowedVm = createVm({ id: 'vm-allowed' as FrontXoVm['id'] })
      const otherVm = createVm({ id: 'vm-other' as FrontXoVm['id'] })

      expect(can({ resource: 'vm', action: 'start', objects: allowedVm })).toBe(true)
      expect(can({ resource: 'vm', action: 'start', objects: otherVm })).toBe(false)
      expect(can({ resource: 'vm', action: 'start', objects: [allowedVm, otherVm] })).toBe(false)
    })

    it('refuses an action denied by a privilege, even when another one grants it', () => {
      const { can } = setupCurrentUserPrivileges({
        currentUser: createUser({ permission: 'none' }),
        privileges: [
          createVmPrivilege({ action: 'start', effect: 'allow' }),
          createVmPrivilege({ action: 'start', effect: 'deny' }),
        ],
      })

      expect(can({ resource: 'vm', action: 'start', objects: createVm() })).toBe(false)
    })

    it('refuses the action and logs the error when a privilege is not supported', () => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})

      const unsupportedPrivilege = {
        ...createVmPrivilege({ action: 'start', effect: 'allow' }),
        action: 'unsupported-action',
      } as unknown as AnyPrivilege

      const { can } = setupCurrentUserPrivileges({
        currentUser: createUser({ permission: 'none' }),
        privileges: [createVmPrivilege({ action: 'start', effect: 'allow' }), unsupportedPrivilege],
      })

      expect(can({ resource: 'vm', action: 'start', objects: createVm() })).toBe(false)
      expect(consoleError).toHaveBeenCalledOnce()
    })
  })

  describe('for objects known only by their id', () => {
    const vmKnownByItsId = { id: 'vm-1' }

    it('allows nothing while the current user is not loaded', () => {
      const { maybeCan } = setupCurrentUserPrivileges({ currentUser: undefined })

      expect(maybeCan({ resource: 'vm', action: 'start', objects: vmKnownByItsId })).toBe(false)
    })

    it('allows everything to an admin', () => {
      const { maybeCan } = setupCurrentUserPrivileges({ currentUser: createUser({ permission: 'admin' }) })

      expect(maybeCan({ resource: 'vm', action: 'start', objects: vmKnownByItsId })).toBe(true)
    })

    it('refuses an action that no privilege grants', () => {
      const { maybeCan } = setupCurrentUserPrivileges({ currentUser: createUser({ permission: 'none' }) })

      expect(maybeCan({ resource: 'vm', action: 'start', objects: vmKnownByItsId })).toBe(false)
    })

    it('follows a selector that only reads the id', () => {
      const { maybeCan } = setupCurrentUserPrivileges({
        currentUser: createUser({ permission: 'none' }),
        privileges: [createVmPrivilege({ action: 'start', effect: 'allow', selector: 'id:vm-1' })],
      })

      expect(maybeCan({ resource: 'vm', action: 'start', objects: vmKnownByItsId })).toBe(true)
      expect(maybeCan({ resource: 'vm', action: 'start', objects: { id: 'vm-other' } })).toBe(false)
    })

    it('allows, without logging an error, when the granting selector reads a field the object lacks', () => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})

      const { can, maybeCan } = setupCurrentUserPrivileges({
        currentUser: createUser({ permission: 'none' }),
        privileges: [createVmPrivilege({ action: 'start', effect: 'allow', selector: 'power_state:Running' })],
      })

      expect(maybeCan({ resource: 'vm', action: 'start', objects: vmKnownByItsId })).toBe(true)
      expect(consoleError).not.toHaveBeenCalled()
      expect(can({ resource: 'vm', action: 'start', objects: vmKnownByItsId })).toBe(false)
    })

    it('allows when the denying selector reads a field the object lacks', () => {
      const { maybeCan } = setupCurrentUserPrivileges({
        currentUser: createUser({ permission: 'none' }),
        privileges: [
          createVmPrivilege({ action: 'start', effect: 'allow' }),
          createVmPrivilege({ action: 'start', effect: 'deny', selector: 'power_state:Running' }),
        ],
      })

      expect(maybeCan({ resource: 'vm', action: 'start', objects: vmKnownByItsId })).toBe(true)
    })

    it('refuses an object denied by its id, even when a selector reading a missing field may grant it', () => {
      const { maybeCan } = setupCurrentUserPrivileges({
        currentUser: createUser({ permission: 'none' }),
        privileges: [
          createVmPrivilege({ action: 'start', effect: 'allow', selector: 'power_state:Running' }),
          createVmPrivilege({ action: 'start', effect: 'deny', selector: 'id:vm-1' }),
        ],
      })

      expect(maybeCan({ resource: 'vm', action: 'start', objects: vmKnownByItsId })).toBe(false)
    })

    it('refuses the action and logs the error when a privilege is not supported', () => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})

      const unsupportedPrivilege = {
        ...createVmPrivilege({ action: 'start', effect: 'allow' }),
        action: 'unsupported-action',
      } as unknown as AnyPrivilege

      const { maybeCan } = setupCurrentUserPrivileges({
        currentUser: createUser({ permission: 'none' }),
        privileges: [unsupportedPrivilege],
      })

      expect(maybeCan({ resource: 'vm', action: 'start', objects: vmKnownByItsId })).toBe(false)
      expect(consoleError).toHaveBeenCalledOnce()
    })
  })
})
