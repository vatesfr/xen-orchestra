import { currentUserMock, mockXoCurrentUser } from '@/test/mock-xo-current-user.ts'
import { disableAutoUnmount, enableAutoUnmount } from '@vue/test-utils'

// Composables that rely on remote resources (e.g. `useXoRoutes`) call `fetch`
// as soon as they are used. In unit tests we never want to hit the network, so
// `fetch` is stubbed with a never-settling promise: the request simply stays
// pending for the lifetime of the test. Tests that need a real response can
// override this stub locally with `vi.stubGlobal('fetch', …)` (see
// `stub-fetch-response.ts`): the stub is installed again before each test, so
// an override never leaks into the next test.
beforeEach(() => {
  vi.stubGlobal(
    'fetch',
    vi.fn(() => new Promise(() => {}))
  )
})

mockXoCurrentUser()

beforeEach(() => {
  currentUserMock.reset()
})

// happy-dom keeps the local storage across the tests of a file: each test starts with an empty one
beforeEach(() => {
  localStorage.clear()
})

// Without test isolation this file runs once per test file in the same module context, and VTU refuses a
// second registration
disableAutoUnmount()
enableAutoUnmount(afterEach)
