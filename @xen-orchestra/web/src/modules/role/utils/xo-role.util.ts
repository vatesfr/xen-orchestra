import type { FrontXoGroup } from '@/modules/group/remote-resources/use-xo-group-collection.ts'
import type { FrontXoRole } from '@/modules/role/remote-resources/use-xo-role-collection.ts'
import type { FrontXoUser } from '@/modules/user/remote-resources/use-xo-user-collection.ts'

export function getRoleUserIds(role: FrontXoRole, roleGroups: FrontXoGroup[]) {
  return Array.from(new Set([...roleGroups.flatMap(group => group.users), ...role.userIds]))
}

export function getUsersAssignableToRole(users: FrontXoUser[], role: FrontXoRole) {
  return users.filter(user => user.permission !== 'admin' && !role.userIds.includes(user.id))
}

export function getRolesAssignableToUser(roles: FrontXoRole[], user: FrontXoUser) {
  if (user.permission === 'admin') {
    return []
  }

  return roles.filter(role => !role.userIds.includes(user.id))
}
