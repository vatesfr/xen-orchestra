import type { FrontXoGroup } from '@/modules/group/remote-resources/use-xo-group-collection.ts'
import type { FrontXoRole } from '@/modules/role/remote-resources/use-xo-role-collection.ts'
import {
  getRolesAssignableToUser,
  getRoleUserIds,
  getUsersAssignableToRole,
} from '@/modules/role/utils/xo-role.util.ts'
import { createUser } from '@/test/create-user.ts'

type UserId = FrontXoRole['userIds'][number]

function createRole(userIds: string[]): FrontXoRole {
  return {
    id: 'role-1' as FrontXoRole['id'],
    name: 'Test Role',
    description: undefined,
    userIds: userIds as UserId[],
    groupIds: [],
    privilegeIds: [],
  }
}

function createGroup(users: string[]): FrontXoGroup {
  return {
    id: 'group-1' as FrontXoGroup['id'],
    name: 'Test Group',
    users: users as UserId[],
    aclRoleIds: [],
  }
}

describe('getRoleUserIds', () => {
  it('unions the direct users with the members of the role groups', () => {
    const role = createRole(['user-1'])

    expect(getRoleUserIds(role, [createGroup(['user-2', 'user-3'])])).toEqual(
      expect.arrayContaining(['user-1', 'user-2', 'user-3'])
    )
  })

  it('counts once a user holding the role both directly and through a group', () => {
    const role = createRole(['user-1'])

    expect(getRoleUserIds(role, [createGroup(['user-1', 'user-2'])])).toHaveLength(2)
  })

  it('counts once a user member of several role groups', () => {
    const role = createRole([])

    expect(getRoleUserIds(role, [createGroup(['user-1']), createGroup(['user-1', 'user-2'])])).toHaveLength(2)
  })

  it('ignores an empty group', () => {
    const role = createRole(['user-1'])

    expect(getRoleUserIds(role, [createGroup([])])).toEqual(['user-1'])
  })
})

describe('getUsersAssignableToRole', () => {
  it('offers the users who do not hold the role yet', () => {
    const holder = createUser({ id: 'user-1' as UserId })
    const candidate = createUser({ id: 'user-2' as UserId })

    expect(getUsersAssignableToRole([holder, candidate], createRole(['user-1']))).toEqual([candidate])
  })

  it('leaves out the administrators, who cannot be assigned a role', () => {
    const admin = createUser({ id: 'user-1' as UserId, permission: 'admin' })
    const candidate = createUser({ id: 'user-2' as UserId })

    expect(getUsersAssignableToRole([admin, candidate], createRole([]))).toEqual([candidate])
  })
})

describe('getRolesAssignableToUser', () => {
  it('offers the roles the user does not hold yet', () => {
    const user = createUser({ id: 'user-1' as UserId })
    const heldRole = createRole(['user-1'])
    const otherRole = createRole(['user-2'])

    expect(getRolesAssignableToUser([heldRole, otherRole], user)).toEqual([otherRole])
  })

  it('offers no role to an administrator', () => {
    const admin = createUser({ id: 'user-1' as UserId, permission: 'admin' })

    expect(getRolesAssignableToUser([createRole([])], admin)).toEqual([])
  })
})
