<template>
  <div class="new-network-buttons-section">
    <UiLink :to="cancelTo" size="medium">
      {{ t('cancel') }}
    </UiLink>
    <UiButton type="submit" size="medium" :accent="accent ?? 'brand'" variant="primary">
      {{ submitLabel }}
    </UiButton>
  </div>
</template>

<script lang="ts" setup>
import UiButton from '@core/components/ui/button/UiButton.vue'
import UiLink from '@core/components/ui/link/UiLink.vue'
import { useCreateAnywayButton } from '@core/composables/create-anyway-button.composable.ts'
import { useI18n } from 'vue-i18n'
import type { RouteLocationRaw } from 'vue-router'

const { hasWarnings = false } = defineProps<{
  cancelTo: RouteLocationRaw
  hasWarnings?: boolean
}>()

const { t } = useI18n()

const { accent, label: submitLabel } = useCreateAnywayButton(() => hasWarnings)
</script>

<style lang="postcss" scoped>
.new-network-buttons-section {
  display: flex;
  justify-content: center;
  align-items: center;
  gap: 2.4rem;
  margin-block-start: 2.4rem;
}
</style>
