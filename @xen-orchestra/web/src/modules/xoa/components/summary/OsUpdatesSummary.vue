<template>
  <div class="os-updates-summary" :class="{ mobile: uiStore.isSmall }">
    <UiCard class="summary-card">
      <UiCardTitle>{{ t('os-updates:available-packages') }}</UiCardTitle>
      <span class="value typo-h3">{{ packageCount }}</span>
    </UiCard>
    <UiCard class="summary-card">
      <UiCardTitle>{{ t('os-updates:security-updates') }}</UiCardTitle>
      <span class="value typo-h3" :class="{ danger: securityUpdateCount > 0 }">{{ securityUpdateCount }}</span>
    </UiCard>
    <UiCard class="summary-card">
      <UiCardTitle>{{ t('os-updates:reboot-pending') }}</UiCardTitle>
      <span class="value typo-h3" :class="{ warning: isRebootRequired }">{{
        isRebootRequired ? t('yes') : t('no')
      }}</span>
      <span class="detail typo-body-regular-small">
        <template v-if="isRebootRequired">
          {{ t('os-updates:reboot-pending-description', { packages: rebootRequiredPackages.join(', ') }) }}
        </template>
        <template v-else>{{ t('os-updates:no-reboot-pending-description') }}</template>
      </span>
    </UiCard>
  </div>
</template>

<script lang="ts" setup>
import UiCard from '@core/components/ui/card/UiCard.vue'
import UiCardTitle from '@core/components/ui/card-title/UiCardTitle.vue'
import { useUiStore } from '@core/stores/ui.store.ts'
import { useI18n } from 'vue-i18n'

defineProps<{
  packageCount: number
  securityUpdateCount: number
  isRebootRequired: boolean
  rebootRequiredPackages: string[]
}>()

const { t } = useI18n()

const uiStore = useUiStore()
</script>

<style lang="postcss" scoped>
.os-updates-summary {
  display: flex;
  gap: 0.8rem;

  &.mobile {
    flex-direction: column;
  }

  .summary-card {
    flex: 1;
    min-width: 0;
  }

  .value {
    color: var(--color-neutral-txt-primary);

    &.danger {
      color: var(--color-danger-txt-base);
    }

    &.warning {
      color: var(--color-warning-txt-base);
    }
  }

  .detail {
    color: var(--color-neutral-txt-secondary);
    overflow-wrap: anywhere;
  }
}
</style>
