<template>
  <AppLayout>
    <RouterView />
  </AppLayout>
  <VtsOverlayList />
  <VtsTooltipList />
</template>

<script lang="ts" setup>
import AppLayout from '@/layouts/AppLayout.vue'
import { useTenantStore } from '@/stores/tenant.store.ts'
import VtsOverlayList from '@core/components/overlay/VtsOverlayList.vue'
import VtsTooltipList from '@core/components/tooltip-list/VtsTooltipList.vue'
import { useChartTheme } from '@core/composables/chart-theme.composable.ts'
import { useUiStore } from '@core/stores/ui.store.ts'
import { useActiveElement, useMagicKeys, whenever } from '@vueuse/core'
import { logicAnd } from '@vueuse/math'
import { computed, watch } from 'vue'

const uiStore = useUiStore()
const tenant = useTenantStore()

// The tenant branding is a theme class on the root element: web-core tokens only, no component override
watch(
  () => tenant.branding.themeClass,
  (next, previous) => {
    const root = document.documentElement
    if (previous !== undefined) {
      root.classList.remove(previous)
    }
    root.classList.add(next)
  },
  { immediate: true }
)

useChartTheme()

if (import.meta.env.DEV) {
  const activeElement = useActiveElement()
  const { D } = useMagicKeys()
  const canToggle = computed(
    () => activeElement.value == null || !['INPUT', 'TEXTAREA'].includes(activeElement.value.tagName)
  )
  whenever(logicAnd(D, canToggle), () => (uiStore.colorMode = uiStore.colorMode === 'dark' ? 'light' : 'dark'))
}
</script>
