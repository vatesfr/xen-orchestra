import { toValue } from 'vue'

// A composable gives its collaborators their arguments as refs or getters, and a list as a list of refs
function unwrapCallArg(arg: unknown) {
  const value = toValue(arg)

  return Array.isArray(value) ? value.map(item => toValue(item)) : value
}

/**
 * The arguments the last call of a mock function was given, unwrapped (each argument, and each item of an argument
 * holding a list); none before it is called. `any` args by default, as for a `vi.fn()`.
 */
export function findCallArgs<TArgs extends unknown[] = any[]>(mockFn: { mock: { lastCall?: unknown[] } }) {
  return (mockFn.mock.lastCall ?? []).map(unwrapCallArg) as TArgs
}
