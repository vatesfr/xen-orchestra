<template>
  <UiCard class="appliance-health-check-card">
    <UiCardTitle>
      {{ t('appliance:health-check') }}
      <template #info>
        <UiLink :href="buildXo5Route('/xoa/support')" size="small">
          {{ t('appliance:run-in-xo-5') }}
        </UiLink>
      </template>
    </UiCardTitle>

    <p class="hint typo-body-regular-small">{{ t('appliance:health-check-in-xo-5') }}</p>
  </UiCard>
</template>

<script lang="ts" setup>
import { useXoRoutes } from '@/shared/remote-resources/use-xo-routes.ts'
import UiCard from '@core/components/ui/card/UiCard.vue'
import UiCardTitle from '@core/components/ui/card-title/UiCardTitle.vue'
import UiLink from '@core/components/ui/link/UiLink.vue'
import { useI18n } from 'vue-i18n'

const { t } = useI18n()

const { buildXo5Route } = useXoRoutes()
</script>

<style lang="postcss" scoped>
.appliance-health-check-card {
  .hint {
    color: var(--color-neutral-txt-secondary);
  }
}
</style>
