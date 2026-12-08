<template>
  <div class="page-not-found">
    <VtsStateHero format="page" type="not-found" size="large">
      {{ t('page-not-found') }}
    </VtsStateHero>
    <UiLink :to="{ name: `/(site)/${siteDefaultTab}` }" size="medium">
      {{ t('back-site-dashboard') }}
    </UiLink>
  </div>
</template>

<script setup lang="ts">
import { useSiteDefaultTab } from '@/modules/site/composables/use-site-default-tab.composable.ts'
import VtsStateHero from '@core/components/state-hero/VtsStateHero.vue'
import UiLink from '@core/components/ui/link/UiLink.vue'
import { useI18n } from 'vue-i18n'

const { t } = useI18n()

const siteDefaultTab = useSiteDefaultTab()
</script>

<style lang="postcss" scoped>
.page-not-found {
  display: flex;
  margin-bottom: 4rem;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2rem;
}
</style>
