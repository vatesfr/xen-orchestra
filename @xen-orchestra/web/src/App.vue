<template>
  <AppLayout>
    <RouterView />
  </AppLayout>
  <VtsOverlayList />
  <VtsTooltipList />
</template>

<script lang="ts" setup>
import AppLayout from '@/layouts/AppLayout.vue'
import { useXoaPackages } from '@/modules/appliance/remote-resources/use-xoa-packages.ts'
import { useTheme } from '@/shared/composables/theme.composable.ts'
import { IS_XOA_BUILD } from '@/shared/constants.ts'
import VtsOverlayList from '@core/components/overlay/VtsOverlayList.vue'
import VtsTooltipList from '@core/components/tooltip-list/VtsTooltipList.vue'
import { useChartTheme } from '@core/composables/chart-theme.composable.ts'
import { locales } from '@core/i18n.ts'
import { useOverlay } from '@core/packages/overlay/use-overlay.ts'
import { useUiStore } from '@core/stores/ui.store.ts'
import { useActiveElement, useLocalStorage, useMagicKeys, whenever } from '@vueuse/core'
import { useCookies } from '@vueuse/integrations/useCookies'
import { logicAnd } from '@vueuse/math'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const uiStore = useUiStore()
const { locale } = useI18n()
const { get } = useCookies()

// Initialize theme on app load
useTheme()

// Checks for XOA updates on app load, then every 12 hours
if (IS_XOA_BUILD) {
  useXoaPackages()
}

// TODO: Remove when we consider XO6 in more advanced state
const isFirstConnection = useLocalStorage('first-connection', true)

const { open: openFirstConnectionModal } = useOverlay({
  component: () => import('@/shared/components/modals/FirstConnectionModal.vue'),
  events: {
    onClose: () => (isFirstConnection.value = false),
  },
})

whenever(isFirstConnection, () => openFirstConnectionModal(), { immediate: true })

const cookieLang = get('lang')
locale.value = cookieLang && locales[cookieLang] ? cookieLang : 'en'

useChartTheme()

if (import.meta.env.DEV) {
  const { locale } = useI18n()
  const activeElement = useActiveElement()
  const { D, L } = useMagicKeys()

  const canToggle = computed(() => {
    if (activeElement.value == null) {
      return true
    }

    return !['INPUT', 'TEXTAREA'].includes(activeElement.value.tagName)
  })

  whenever(logicAnd(D, canToggle), () => (uiStore.colorMode = uiStore.colorMode === 'dark' ? 'light' : 'dark'))

  whenever(logicAnd(L, canToggle), () => (locale.value = locale.value === 'en' ? 'fr' : 'en'))
}
</script>
