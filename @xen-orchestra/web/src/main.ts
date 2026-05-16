import { formValidationConfig } from '@/plugins/form-validation.config.ts'
import { IS_XOA_BUILD } from '@/shared/constants.ts'
import type { XoRoutes } from '@/shared/types/xo-routes.type.ts'
import i18n from '@core/i18n.ts'
import { useOverlayStore } from '@core/packages/overlay/use-overlay-store.ts'
import { RegleVuePlugin } from '@regle/core'
import type { XoUser } from '@vates/types'
import { useFetch } from '@vueuse/core'
import { createPinia } from 'pinia'
import { createApp } from 'vue'
import { createRouter, createWebHashHistory } from 'vue-router'
import { handleHotUpdate, routes } from 'vue-router/auto-routes'
import App from './App.vue'
import '@xen-orchestra/web-core/assets/css/base.pcss'
import '@core/assets/css/_themes.pcss'
import 'vue-virtual-scroller/dist/vue-virtual-scroller.css'

// `useXoRoutes` is not used on purpose: the redirection must be decided before mounting anything from XO 6 (UI, stores…)
async function getXo5RedirectPath(): Promise<string | undefined> {
  const { data: me } = await useFetch('/rest/v0/users/me').json<XoUser>()

  if (me.value === null) {
    console.error('Unexpected response from `/users/me` endpoint')
    return undefined
  }

  if (me.value.permission === 'admin') {
    return undefined
  }

  const { data: routes } = await useFetch('/rest/v0/gui-routes').json<XoRoutes>()

  if (routes.value === null) {
    console.error('Unexpected response from `gui-routes` endpoint')
    return undefined
  }

  if (routes.value.xo6AllowNonAdminUsers) {
    return undefined
  }

  return routes.value.xo5
}

async function init() {
  // eslint-disable-next-line no-console
  console.info(`[XO6] build origin: ${IS_XOA_BUILD ? 'XOA' : 'sources'}`)

  if (import.meta.env.PROD) {
    const xo5RedirectPath = await getXo5RedirectPath()

    if (xo5RedirectPath !== undefined) {
      window.location.replace(xo5RedirectPath)
      return
    }
  }

  const app = createApp(App)

  const router = createRouter({
    history: createWebHashHistory(),
    routes,
  })

  if (import.meta.hot) {
    handleHotUpdate(router)
  }

  const pinia = createPinia()

  // Load plugins — each dynamic import becomes a separate Vite chunk (PoC)
  const { default: xoaPlugin } = await import('./plugins/xoa/index.ts')
  await xoaPlugin.install({ router, pinia })

  app.use(i18n)
  app.use(pinia)
  app.use(router)
  app.use(RegleVuePlugin, formValidationConfig)

  try {
    await router.isReady()
  } catch (error) {
    console.error('Initial navigation failed', error)
  }

  router.afterEach(() => useOverlayStore().abortAll())

  app.mount('#app')
}

init()
