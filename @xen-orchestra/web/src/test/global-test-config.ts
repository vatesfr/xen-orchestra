import { formValidationConfig } from '@/plugins/form-validation.config.ts'
import { createTestRouter } from '@/test/create-test-router.ts'
import { createGlobalTestConfig as createCoreGlobalTestConfig } from '@core-test/create-global-test-config.ts'
import { RegleVuePlugin } from '@regle/core'
import type { Component, Plugin } from 'vue'
import type { Router } from 'vue-router'

/**
 * Shared `global` mounting options for component and composable tests: the
 * web-core ones (the real `vue-i18n` instance, so translations resolve to actual
 * strings, plus a Pinia and a router, both created per call to keep tests
 * isolated), plus the app form validation messages.
 *
 * The router is not only for components rendering `RouterLink`: the shared
 * `useUiStore` calls `useRouter()`/`useRoute()` in its setup, so every component
 * reaching that store (`VtsStateHero`, `VtsKeyValueRow`, `UiTabItem`…) needs one —
 * without it the injections miss, and reading `uiStore.hasUi` would throw.
 *
 * Pass a `router` to navigate before mounting, which is what makes an active
 * route assertable, `stubs` to replace the children covered by their own test,
 * and `provide` to stand in for what a parent component would provide (a root
 * component injects from the app).
 */
export function createGlobalTestConfig({
  router = createTestRouter(),
  stubs = {},
  provide = {},
}: { router?: Router; stubs?: Record<string, Component | boolean>; provide?: Record<symbol, unknown> } = {}) {
  const { plugins, ...config } = createCoreGlobalTestConfig({ provide, router })

  return {
    ...config,
    plugins: [...plugins, [RegleVuePlugin, formValidationConfig]] as (Plugin | [Plugin, ...unknown[]])[],
    stubs,
  }
}
