import { disposeTestPinias } from '@core-test/test-pinia.ts'
import { enableAutoUnmount } from '@vue/test-utils'

/**
 * Unmounts every mounted wrapper after each test, then drops the devtools plugins `vue-i18n` buffered and disposes the
 * Pinias of that test. Called once by each package's `setup.ts`.
 */
export function registerTestCleanup() {
  // Registered before the auto-unmount: the `afterEach` hooks run in reverse order, so the stores outlive the components
  afterEach(disposeTestPinias)

  // Without Vue devtools, `vue-i18n` (through `@vue/devtools-api` 6) buffers its devtools plugin, which holds the
  // app, in this global on every `app.use(i18n)`, and nothing ever empties it: every mounted app would stay in
  // memory, with its components and stores, until the worker runs out of heap
  afterEach(() => Reflect.deleteProperty(globalThis, '__VUE_DEVTOOLS_PLUGINS__'))

  enableAutoUnmount(afterEach)
}
