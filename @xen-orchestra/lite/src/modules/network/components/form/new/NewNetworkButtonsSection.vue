<template>
  <div class="new-network-buttons-section">
    <UiLink :to="cancelTo" size="medium">
      {{ t('cancel') }}
    </UiLink>
    <UiButton type="submit" size="medium" :accent="submitAccent" variant="primary">
      {{ submitLabel }}
    </UiButton>
  </div>
</template>

<script lang="ts" setup>
import UiButton, { type ButtonAccent } from '@core/components/ui/button/UiButton.vue'
import UiLink from '@core/components/ui/link/UiLink.vue'
import { useI18n } from 'vue-i18n'
import type { RouteLocationRaw } from 'vue-router'

const { submitAccent = 'brand' } = defineProps<{
  submitLabel: string
  submitAccent?: ButtonAccent
  cancelTo: RouteLocationRaw
}>()

const { t } = useI18n()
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
