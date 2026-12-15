import { useCurrentUserPrivileges } from '@/modules/user/composables/use-current-user-privileges.composable.ts'
import { useXoCurrentUserPrivilegeCollection } from '@/modules/user/remote-resources/use-xo-current-user-privilege-collection.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { createPrivilege } from '@/test/create-privilege.ts'
import { createUser } from '@/test/create-user.ts'
import { createVm } from '@/test/create-vm.ts'
import { isRemoteResourceEnabled } from '@/test/is-remote-resource-enabled.ts'
import { currentUserMock } from '@/test/mock-xo-current-user.ts'
import { mockedExport } from '@/test/spy-on-module.ts'
import type { XoUser } from '@vates/types'
import type { AnyPrivilege, Privilege } from '@xen-orchestra/acl'

const useXoCurrentUserPrivilegeCollectionMock = mockedExport(useXoCurrentUserPrivilegeCollection)

afterEach(() => {
  vi.restoreAllMocks()
})

function createVmPrivilege(privilege: Pick<Privilege<'vm'>, 'action' | 'effect' | 'selector'>): AnyPrivilege {
  return createPrivilege({ resource: 'vm', ...privilege })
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
      const { maybeCan, isReady } = setupCurrentUserPrivileges({ currentUser: undefined })

      expect(isReady.value).toBe(false)
      expect(maybeCan({ resource: 'vm', action: 'start', objects: createVm() })).toBe(false)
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
      const { maybeCan, isReady } = setupCurrentUserPrivileges({
        currentUser: createUser({ permission: 'admin' }),
        arePrivilegesReady: false,
      })

      expect(isRemoteResourceEnabled(useXoCurrentUserPrivilegeCollectionMock)).toBe(false)
      expect(isReady.value).toBe(true)
      expect(maybeCan({ resource: 'vm', action: 'start', objects: createVm() })).toBe(true)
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
      const { maybeCan, isReady } = setupCurrentUserPrivileges({
        currentUser: createUser({ permission: 'none' }),
        privileges: [createVmPrivilege({ action: 'start', effect: 'allow' })],
        arePrivilegesReady: false,
      })

      expect(isReady.value).toBe(false)
      expect(maybeCan({ resource: 'vm', action: 'start', objects: createVm() })).toBe(false)

      currentUserMock.arePrivilegesReady.value = true

      expect(isReady.value).toBe(true)
      expect(maybeCan({ resource: 'vm', action: 'start', objects: createVm() })).toBe(true)
    })

    it('is settled once the privileges are loaded', () => {
      const { isSettled } = setupCurrentUserPrivileges({
        currentUser: createUser({ permission: 'none' }),
        arePrivilegesReady: false,
      })

      expect(isSettled.value).toBe(false)

      currentUserMock.arePrivilegesReady.value = true

      expect(isSettled.value).toBe(true)
    })

    it('is settled, allowing nothing, when the privileges cannot be fetched', () => {
      const { maybeCan, isSettled } = setupCurrentUserPrivileges({
        currentUser: createUser({ permission: 'none' }),
        arePrivilegesReady: false,
      })

      currentUserMock.hasPrivilegeFetchError.value = true

      expect(isSettled.value).toBe(true)
      expect(maybeCan({ resource: 'vm', action: 'start', objects: createVm() })).toBe(false)
    })

    it('refuses an action that no privilege grants', () => {
      const { maybeCan } = setupCurrentUserPrivileges({
        currentUser: createUser({ permission: 'none' }),
        privileges: [createVmPrivilege({ action: 'start', effect: 'allow' })],
      })

      expect(maybeCan({ resource: 'vm', action: 'delete', objects: createVm() })).toBe(false)
    })

    it('only allows the objects matching the selector of the privilege', () => {
      const { maybeCan } = setupCurrentUserPrivileges({
        currentUser: createUser({ permission: 'none' }),
        privileges: [createVmPrivilege({ action: 'start', effect: 'allow', selector: 'id:vm-allowed' })],
      })

      const allowedVm = createVm({ id: 'vm-allowed' as FrontXoVm['id'] })
      const otherVm = createVm({ id: 'vm-other' as FrontXoVm['id'] })

      expect(maybeCan({ resource: 'vm', action: 'start', objects: allowedVm })).toBe(true)
      expect(maybeCan({ resource: 'vm', action: 'start', objects: otherVm })).toBe(false)
      expect(maybeCan({ resource: 'vm', action: 'start', objects: [allowedVm, otherVm] })).toBe(false)
    })

    it('refuses an action denied by a privilege, even when another one grants it', () => {
      const { maybeCan } = setupCurrentUserPrivileges({
        currentUser: createUser({ permission: 'none' }),
        privileges: [
          createVmPrivilege({ action: 'start', effect: 'allow' }),
          createVmPrivilege({ action: 'start', effect: 'deny' }),
        ],
      })

      expect(maybeCan({ resource: 'vm', action: 'start', objects: createVm() })).toBe(false)
    })

    it('refuses the action and logs the error when a privilege is not supported', () => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})

      const unsupportedPrivilege = {
        ...createVmPrivilege({ action: 'start', effect: 'allow' }),
        action: 'unsupported-action',
      } as unknown as AnyPrivilege

      const { maybeCan } = setupCurrentUserPrivileges({
        currentUser: createUser({ permission: 'none' }),
        privileges: [createVmPrivilege({ action: 'start', effect: 'allow' }), unsupportedPrivilege],
      })

      expect(maybeCan({ resource: 'vm', action: 'start', objects: createVm() })).toBe(false)
      expect(consoleError).toHaveBeenCalledOnce()
    })
  })

  describe('for objects known only by their id', () => {
    const vmKnownByItsId = { id: 'vm-1' }

    it('allows, without logging an error, when the granting selector reads a field the object lacks', () => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})

      const { maybeCan } = setupCurrentUserPrivileges({
        currentUser: createUser({ permission: 'none' }),
        privileges: [createVmPrivilege({ action: 'start', effect: 'allow', selector: 'power_state:Running' })],
      })

      expect(maybeCan({ resource: 'vm', action: 'start', objects: vmKnownByItsId })).toBe(true)
      expect(consoleError).not.toHaveBeenCalled()
    })

    it('refuses when the granting selector reads a known field the object lacks', () => {
      const { maybeCan } = setupCurrentUserPrivileges({
        currentUser: createUser({ permission: 'none' }),
        privileges: [createVmPrivilege({ action: 'start', effect: 'allow', selector: 'power_state:Running' })],
      })

      const vmWithoutPowerState: { id: string; power_state?: string } = { id: 'vm-1' }

      const canStartVm = maybeCan({
        resource: 'vm',
        action: 'start',
        objects: vmWithoutPowerState,
        knownFields: ['power_state'],
      })

      expect(canStartVm).toBe(false)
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
  })

  describe('cannot', () => {
    it('is true until the privileges are loaded', () => {
      const { cannot } = setupCurrentUserPrivileges({
        currentUser: createUser({ permission: 'none' }),
        privileges: [createVmPrivilege({ action: 'start', effect: 'allow' })],
        arePrivilegesReady: false,
      })

      expect(cannot({ resource: 'vm', action: 'start', objects: createVm() })).toBe(true)

      currentUserMock.arePrivilegesReady.value = true

      expect(cannot({ resource: 'vm', action: 'start', objects: createVm() })).toBe(false)
    })

    it('is true for an action that no privilege grants', () => {
      const { cannot } = setupCurrentUserPrivileges({
        currentUser: createUser({ permission: 'none' }),
        privileges: [createVmPrivilege({ action: 'start', effect: 'allow' })],
      })

      expect(cannot({ resource: 'vm', action: 'delete', objects: createVm() })).toBe(true)
    })

    it('is false when the granting selector reads a field the object lacks', () => {
      const { cannot } = setupCurrentUserPrivileges({
        currentUser: createUser({ permission: 'none' }),
        privileges: [createVmPrivilege({ action: 'start', effect: 'allow', selector: 'power_state:Running' })],
      })

      expect(cannot({ resource: 'vm', action: 'start', objects: { id: 'vm-1' } })).toBe(false)
    })
  })
})
