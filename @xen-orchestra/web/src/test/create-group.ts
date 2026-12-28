import type { FrontXoGroup } from '@/modules/group/remote-resources/use-xo-group-collection.ts'

/**
 * Builds a fully-populated `FrontXoGroup` for use in tests. Pass `overrides` to
 * tweak only the fields relevant to the case under test.
 */
export function createGroup(overrides: Partial<FrontXoGroup> = {}): FrontXoGroup {
  return {
    id: 'group-1' as FrontXoGroup['id'],
    name: 'Test group',
    users: [],
    aclRoleIds: [],
    ...overrides,
  }
}
