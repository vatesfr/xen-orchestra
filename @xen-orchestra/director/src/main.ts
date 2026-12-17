import i18n from '@core/i18n.ts'
import { useOverlayStore } from '@core/packages/overlay/use-overlay-store.ts'
import { createPinia } from 'pinia'
import { createApp } from 'vue'
import { createRouter, createWebHashHistory } from 'vue-router'
import { handleHotUpdate, routes } from 'vue-router/auto-routes'
import App from './App.vue'
import '@xen-orchestra/web-core/assets/css/base.pcss'
import '@/assets/css/theme-helios.pcss'

async function init() {
  const app = createApp(App)

  const router = createRouter({
    history: createWebHashHistory(),
    routes,
  })

  if (import.meta.hot) {
    handleHotUpdate(router)
  }

  app.use(i18n)
  app.use(createPinia())
  app.use(router)

  try {
    await router.isReady()
  } catch (error) {
    console.error('Initial navigation failed', error)
  }

  router.afterEach(() => useOverlayStore().abortAll())

  app.mount('#app')
}

init()
