<template>
  <AppLayout>
    <VtsStateHero v-if="portal.loading && portal.me === undefined" format="page" size="large" type="busy" />
    <VtsStateHero
      v-else-if="portal.me !== undefined && portal.projects.length === 0 && !portal.me.isProviderAdmin"
      format="page"
      size="medium"
      type="no-data"
    >
      {{ t('dir:no-group') }}
    </VtsStateHero>
    <RouterView v-else-if="portal.me !== undefined" />
  </AppLayout>
  <VtsOverlayList />
  <VtsTooltipList />
</template>

<script lang="ts" setup>
import AppLayout from '@/layouts/AppLayout.vue'
import { usePortalStore } from '@/stores/portal.store.ts'
import VtsOverlayList from '@core/components/overlay/VtsOverlayList.vue'
import VtsStateHero from '@core/components/state-hero/VtsStateHero.vue'
import VtsTooltipList from '@core/components/tooltip-list/VtsTooltipList.vue'
import { useChartTheme } from '@core/composables/chart-theme.composable.ts'
import { useUiStore } from '@core/stores/ui.store.ts'
import { useActiveElement, useMagicKeys, whenever } from '@vueuse/core'
import { logicAnd } from '@vueuse/math'
import { computed, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'

const { t, locale } = useI18n()
const uiStore = useUiStore()
const portal = usePortalStore()

locale.value = 'fr'
document.documentElement.lang = 'fr'
document.documentElement.classList.add(portal.branding.themeClass)

useChartTheme()
onMounted(() => portal.load())

if (import.meta.env.DEV) {
  const activeElement = useActiveElement()
  const { D } = useMagicKeys()
  const canToggle = computed(
    () => activeElement.value == null || !['INPUT', 'TEXTAREA'].includes(activeElement.value.tagName)
  )
  whenever(logicAnd(D, canToggle), () => (uiStore.colorMode = uiStore.colorMode === 'dark' ? 'light' : 'dark'))
}
</script>
