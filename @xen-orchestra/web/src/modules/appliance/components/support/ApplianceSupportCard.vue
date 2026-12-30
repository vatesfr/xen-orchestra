<template>
  <UiCard class="appliance-support-card">
    <UiCardTitle>{{ t('support') }}</UiCardTitle>
    <p class="hint typo-body-regular-small">{{ t('appliance:support-bundle-hint') }}</p>
    <div>
      <ApplianceExportSupportBundleButton />
    </div>
  </UiCard>
</template>

<script lang="ts" setup>
import ApplianceExportSupportBundleButton from '@/modules/appliance/components/actions/export-support-bundle/ApplianceExportSupportBundleButton.vue'
import UiCard from '@core/components/ui/card/UiCard.vue'
import UiCardTitle from '@core/components/ui/card-title/UiCardTitle.vue'
import { useI18n } from 'vue-i18n'

const { t } = useI18n()
</script>

<style lang="postcss" scoped>
.appliance-support-card {
  .hint {
    color: var(--color-neutral-txt-secondary);
  }
}
</style>
