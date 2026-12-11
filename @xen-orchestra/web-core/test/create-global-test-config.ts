import i18n from '@core/i18n.ts'
import { createTestPinia } from '@core-test/test-pinia.ts'
import { createMemoryHistory, createRouter, type Router } from 'vue-router'

/**
 * Shared `global` mounting options for component tests: the real `vue-i18n` instance, plus a Pinia and a router,
 * both created per call to keep tests isolated.
 *
 * Pass `provide` to stand in for what a parent component would provide (a root component injects from the app), and
 * `router` to replace the router of a single empty route.
 *
 * The router is there for `useUiStore`, which calls `useRouter()`/`useRoute()` in its setup: every component reaching
 * that store (`VtsStateHero`, `VtsSuccessStateHero`…) needs one.
 */
export function createGlobalTestConfig({
  provide = {},
  router = createRootRouter(),
}: { provide?: Record<symbol, unknown>; router?: Router } = {}) {
  return { plugins: [i18n, createTestPinia(), router], provide }
}

function createRootRouter() {
  return createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/', component: { render: () => null } }],
  })
}
