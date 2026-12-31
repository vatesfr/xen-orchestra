import { createPinia, disposePinia, type Pinia } from 'pinia'

const testPinias = new Set<Pinia>()

/**
 * A Pinia for one mount, disposed after the test by `disposeTestPinias` (`registerTestCleanup`): a store left
 * alive would keep its effects, such as a `window` listener, running into the next tests.
 */
export function createTestPinia() {
  const pinia = createPinia()

  testPinias.add(pinia)

  return pinia
}

export function disposeTestPinias() {
  testPinias.forEach(pinia => disposePinia(pinia))
  testPinias.clear()
}
