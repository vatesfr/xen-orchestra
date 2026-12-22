<template>
  <div class="vm-backup-archive-restore-review-section">
    <UiTitle>
      {{ title }}
      <template #action>
        <UiButton variant="tertiary" accent="brand" size="medium" left-icon="action:edit" @click="emit('edit')">
          {{ t('action:edit') }}
        </UiButton>
      </template>
    </UiTitle>
    <slot />
  </div>
</template>

<script lang="ts" setup>
import UiButton from '@core/components/ui/button/UiButton.vue'
import UiTitle from '@core/components/ui/title/UiTitle.vue'
import { useI18n } from 'vue-i18n'

defineProps<{
  title: string
}>()

const emit = defineEmits<{
  edit: []
}>()

defineSlots<{
  default(): any
}>()

const { t } = useI18n()
</script>

<style lang="postcss" scoped>
.vm-backup-archive-restore-review-section {
  display: flex;
  flex-direction: column;
  gap: 1.6rem;

  :deep(.ui-subtitle) {
    margin-block-start: 1.6rem;
  }

  :deep(.vts-tabular-key-value-list) {
    grid-template-columns: minmax(min-content, 28rem) 1fr;
    row-gap: 0.8rem;
  }
}
</style>
