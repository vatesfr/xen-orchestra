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
import UiButton from '@core/components/ui/button/UiButton.vue'
import UiLink from '@core/components/ui/link/UiLink.vue'
import { useCreateAnywayButton } from '@core/composables/create-anyway-button.composable.ts'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { RouteLocationRaw } from 'vue-router'

const { hasWarningsOnly = false } = defineProps<{
  cancelTo: RouteLocationRaw
  hasWarningsOnly?: boolean
}>()

const { t } = useI18n()

const { accent, label: submitLabel } = useCreateAnywayButton(() => hasWarningsOnly)

const submitAccent = computed(() => accent.value ?? 'brand')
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
