import { fileURLToPath, URL } from 'node:url'
import vueI18n from '@intlify/unplugin-vue-i18n/vite'
import vue from '@vitejs/plugin-vue'
import { defineConfig, PluginOption } from 'vite'
import vueRouter from 'vue-router/vite'

// Same scaffold as @xen-orchestra/web: web-core is consumed from source through the `@core` alias.
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [
    vueRouter({
      dts: mode === 'development' ? './src/route-map.d.ts' : false,
    }),
    vue(),
    vueI18n({
      include: [
        fileURLToPath(new URL('../web-core/lib/locales/en.json', import.meta.url)),
        fileURLToPath(new URL('../web-core/lib/locales/fr.json', import.meta.url)),
        fileURLToPath(new URL('./src/locales/**', import.meta.url)),
      ],
    }),
  ] as PluginOption[],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      '@core': fileURLToPath(new URL('../web-core/lib', import.meta.url)),
    },
  },
  server: {
    port: 5180,
  },
}))
