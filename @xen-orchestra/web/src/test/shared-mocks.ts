import { ref, type Ref } from 'vue'

type SharedMock = { reset(): void }

// Kept on `globalThis`, like the spies of `spy-on-module.ts`: without test isolation, the setup files run again for
// each test file, and so may this module, while the shared mocks loaded by previous files stay registered
const sharedMocks = ((globalThis as { __sharedMocks?: unknown }).__sharedMocks ??=
  new Set<SharedMock>()) as Set<SharedMock>

/**
 * Registers a shared mock of `src/test/`: `global-module-mocks.ts` resets it before each test, before the `beforeEach`
 * of the test file, so a test file never resets it. Only for a mock whose `reset()` changes its own state: never one
 * that sets a spy of `global-module-mocks.ts` (`createJobStub`, `createModalMock`, `mockedExport`), which would then
 * replace that export in every test file, the tests of the real export included.
 */
export function defineSharedMock<TMock extends SharedMock>(mock: TMock) {
  sharedMocks.add(mock)

  return mock
}

// Run before each test by `global-module-mocks.ts`
export function resetSharedMocks() {
  for (const mock of sharedMocks) {
    mock.reset()
  }
}

export type MockState<TValues extends object> = { [TKey in keyof TValues]: Ref<TValues[TKey]> } & SharedMock

/**
 * The state of a shared mock, registered with `defineSharedMock`: a ref per value `getInitialValues` returns, set back
 * to a fresh initial value before each test.
 */
export function defineMockState<TValues extends object>(getInitialValues: () => TValues) {
  const initialValues = getInitialValues()
  const refs = Object.fromEntries(Object.entries(initialValues).map(([name, value]) => [name, ref(value)]))

  return defineSharedMock({
    ...refs,
    reset() {
      for (const [name, value] of Object.entries(getInitialValues())) {
        refs[name].value = value
      }
    },
  } as MockState<TValues>)
}
