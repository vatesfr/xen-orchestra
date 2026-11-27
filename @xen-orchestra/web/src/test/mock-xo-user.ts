import type { useXoUserResource as realUseXoUserResource } from '@/modules/user/remote-resources/use-xo-user.ts'
import { defineMockState } from '@/test/shared-mocks.ts'
import { mockModule } from '@/test/spy-on-module.ts'
import type { XoUser } from '@vates/types'

// Shared state of the mocked user resource: a test sets the user it fetches
export const userResourceMock = defineMockState(() => ({ user: undefined as XoUser | undefined }))

// Mocked with `mockXoUser()`
export const useXoUserResource = (() => ({ user: userResourceMock.user })) as unknown as typeof realUseXoUserResource

// Replaces the module in every test of the file: call it at the top level of the test file
export function mockXoUser() {
  mockModule(import('@/modules/user/remote-resources/use-xo-user.ts'), () => import('@/test/mock-xo-user.ts'))
}
