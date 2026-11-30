import { defineSharedMock } from '@/test/shared-mocks.ts'
import { defineModuleMock } from '@/test/spy-on-module.ts'

// `monitorTask` waits for a task of the task collection, which would open an SSE subscription: a test sets what it
// answers (a task settling with no result after a reset)
export const taskUtilsMock = defineSharedMock({
  monitorTask: vi.fn(),
  reset() {
    this.monitorTask.mockReset()
    this.monitorTask.mockResolvedValue(undefined)
  },
})

type MockedPost = {
  mockImplementation(implementation: (url: string) => Promise<{ taskId: string }>): unknown
}

// Makes the mocked `fetchPost` answer each request with the task `task-of-<url>`, the one `monitorTask` then waits for
export function answerPostsWithTask(post: MockedPost) {
  post.mockImplementation(async (url: string) => ({ taskId: `task-of-${url}` }))
}

// Replaces the module in every test of the file: call it at the top level of the test file
export const mockXoTaskUtils = defineModuleMock(
  () => import('@/shared/composables/xo-task-utils.composable.ts'),
  'useXoTaskUtils',
  () => ({ monitorTask: taskUtilsMock.monitorTask })
)
