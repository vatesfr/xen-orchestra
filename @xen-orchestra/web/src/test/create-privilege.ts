import type { AnyPrivilege, Privilege, SupportedResource } from '@xen-orchestra/acl'

type PrivilegeDefinition = {
  [Resource in SupportedResource]: Pick<Privilege<Resource>, 'resource' | 'action'> &
    Partial<Pick<Privilege<Resource>, 'effect' | 'selector'>>
}[SupportedResource]

/**
 * Builds a privilege allowing `action` on `resource`. Pass `effect` or
 * `selector` to deny it or to narrow it to some objects.
 */
export function createPrivilege(privilege: PrivilegeDefinition): AnyPrivilege {
  return {
    id: 'privilege-1' as AnyPrivilege['id'],
    roleId: 'role-1' as AnyPrivilege['roleId'],
    effect: 'allow',
    ...privilege,
  }
}
