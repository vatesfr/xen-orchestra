import { defineMockState } from '@/test/shared-mocks.ts'
import { defineModuleMock } from '@/test/spy-on-module.ts'
import type { XoUser } from '@vates/types'

// Shared state of the mocked user resource: a test sets the user it fetches
export const userResourceMock = defineMockState(() => ({ user: undefined as XoUser | undefined }))

// Replaces the module in every test of the file: call it at the top level of the test file
export const mockXoUser = defineModuleMock(
  () => import('@/modules/user/remote-resources/use-xo-user.ts'),
  'useXoUserResource',
  () => ({ user: userResourceMock.user })
)
