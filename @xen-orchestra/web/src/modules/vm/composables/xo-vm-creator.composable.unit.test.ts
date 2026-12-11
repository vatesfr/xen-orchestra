import { useXoUserResource } from '@/modules/user/remote-resources/use-xo-user.ts'
import { useXoVmCreator } from '@/modules/vm/composables/xo-vm-creator.composable.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { createUser } from '@/test/create-user.ts'
import { createVm } from '@/test/create-vm.ts'
import { isRemoteResourceEnabled } from '@/test/is-remote-resource-enabled.ts'
import { currentUserMock, mockXoCurrentUser } from '@/test/mock-xo-current-user.ts'
import { mockXoUser, userResourceMock } from '@/test/mock-xo-user.ts'
import { mountComposableWithI18n } from '@/test/mount-composable.ts'
import { mockedExport } from '@/test/spy-on-module.ts'
import type { XoUser } from '@vates/types'
import type { AnyPrivilege } from '@xen-orchestra/acl'

mockXoCurrentUser()
mockXoUser()

const useXoUserResourceMock = mockedExport(useXoUserResource)

const CREATOR_ID = 'user-creator' as XoUser['id']

const vmWithCreator = createVm({ creation: { user: CREATOR_ID } })

const readCreatorPrivilege: AnyPrivilege = {
  id: 'privilege-1' as AnyPrivilege['id'],
  roleId: 'role-1' as AnyPrivilege['roleId'],
  resource: 'user',
  action: 'read',
  effect: 'allow',
  selector: `id:${CREATOR_ID}`,
}

function mountVmCreator(vm: FrontXoVm = vmWithCreator) {
  return mountComposableWithI18n(() => useXoVmCreator(vm))
}

beforeEach(() => {
  currentUserMock.reset()
  userResourceMock.reset()
})

describe('useXoVmCreator', () => {
  it('reads the creator of the VM for an admin', () => {
    userResourceMock.user.value = createUser({ id: CREATOR_ID, name: 'alice' })

    const result = mountVmCreator()

    expect(isRemoteResourceEnabled(useXoUserResourceMock)).toBe(true)
    expect(result.creatorLabel).toBe('alice')
  })

  it('labels a creator without a name with their email', () => {
    userResourceMock.user.value = createUser({ id: CREATOR_ID, name: '', email: 'alice@example.com' })

    expect(mountVmCreator().creatorLabel).toBe('alice@example.com')
  })

  it('labels a creator the current user cannot read as unknown, without fetching it', () => {
    currentUserMock.setAdmin(false)

    const result = mountVmCreator()

    expect(isRemoteResourceEnabled(useXoUserResourceMock)).toBe(false)
    expect(result.creatorLabel).toBe(result.t('unknown'))
  })

  it('reads a creator the privileges of the current user allow to read', () => {
    currentUserMock.setAdmin(false)
    currentUserMock.privileges.value = [readCreatorPrivilege]

    mountVmCreator()

    expect(isRemoteResourceEnabled(useXoUserResourceMock)).toBe(true)
  })

  it('reads a creator that a privilege may allow to read, depending on a field only the server knows', () => {
    currentUserMock.setAdmin(false)
    currentUserMock.privileges.value = [{ ...readCreatorPrivilege, selector: 'permission:none' }]

    mountVmCreator()

    expect(isRemoteResourceEnabled(useXoUserResourceMock)).toBe(true)
  })

  it('reads the creator when the current user created the VM', () => {
    currentUserMock.currentUser.value = createUser({ id: CREATOR_ID })

    mountVmCreator()

    expect(isRemoteResourceEnabled(useXoUserResourceMock)).toBe(true)
  })

  it('labels the creator of a VM that records none as unknown, without fetching anything', () => {
    const result = mountVmCreator(createVm())

    expect(isRemoteResourceEnabled(useXoUserResourceMock)).toBe(false)
    expect(result.creatorLabel).toBe(result.t('unknown'))
  })
})
