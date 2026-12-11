import { disposeTestPinias } from '@core-test/test-pinia.ts'
import { enableAutoUnmount } from '@vue/test-utils'

/**
 * Unmounts every mounted wrapper after each test, then disposes the Pinias of that test. Called once by each package's
 * `setup.ts`.
 */
export function registerTestCleanup() {
  // Registered before the auto-unmount: the `afterEach` hooks run in reverse order, so the stores outlive the components
  afterEach(disposeTestPinias)

  enableAutoUnmount(afterEach)
}
