import type {
  FrontXoGroup,
  useXoGroupCollection as realUseXoGroupCollection,
} from '@/modules/group/remote-resources/use-xo-group-collection.ts'
import type {
  FrontXoRole,
  useXoRoleCollection as realUseXoRoleCollection,
} from '@/modules/role/remote-resources/use-xo-role-collection.ts'
import type {
  FrontXoUser,
  useXoUserCollection as realUseXoUserCollection,
} from '@/modules/user/remote-resources/use-xo-user-collection.ts'
import { createMockCollection } from '@/test/find-by-id.ts'
import { defineModuleMocks } from '@/test/spy-on-module.ts'
import { ref } from 'vue'

// Shared state of the mocked collections of the users, their groups and their roles: a test sets the objects it needs,
// reset it in `beforeEach`
export const accessCollectionsMock = {
  groups: ref<FrontXoGroup[]>([]),
  areGroupsReady: ref(true),
  roles: ref<FrontXoRole[]>([]),
  areRolesReady: ref(true),
  users: ref<FrontXoUser[]>([]),
  areUsersReady: ref(true),
  reset() {
    this.groups.value = []
    this.areGroupsReady.value = true
    this.roles.value = []
    this.areRolesReady.value = true
    this.users.value = []
    this.areUsersReady.value = true
  },
}

// Mocked with `mockXoAccessCollections(...collections)`: every mocked module picks its own export
export const useXoGroupCollection = (() => ({
  ...createMockCollection('Group', 'Groups', accessCollectionsMock.groups, accessCollectionsMock.areGroupsReady),
})) as unknown as typeof realUseXoGroupCollection

export const useXoRoleCollection = (() => ({
  ...createMockCollection('Role', 'Roles', accessCollectionsMock.roles, accessCollectionsMock.areRolesReady),
})) as unknown as typeof realUseXoRoleCollection

export const useXoUserCollection = (() => ({
  ...createMockCollection('User', 'Users', accessCollectionsMock.users, accessCollectionsMock.areUsersReady),
})) as unknown as typeof realUseXoUserCollection

// Replaces the modules of the given collections in every test of the file: call it at the top level of the test file
export const mockXoAccessCollections = defineModuleMocks(
  {
    group: () => import('@/modules/group/remote-resources/use-xo-group-collection.ts'),
    role: () => import('@/modules/role/remote-resources/use-xo-role-collection.ts'),
    user: () => import('@/modules/user/remote-resources/use-xo-user-collection.ts'),
  },
  () => import('@/test/mock-xo-access-collections.ts')
)
