import type { FrontXoRole } from '@/modules/role/remote-resources/use-xo-role-collection.ts'

/**
 * Builds a fully-populated `FrontXoRole` for use in tests. Pass `overrides` to
 * tweak only the fields relevant to the case under test.
 */
export function createRole(overrides: Partial<FrontXoRole> = {}): FrontXoRole {
  return {
    id: 'role-1' as FrontXoRole['id'],
    name: 'Test role',
    description: 'A test role',
    userIds: [],
    groupIds: [],
    privilegeIds: [],
    ...overrides,
  }
}
