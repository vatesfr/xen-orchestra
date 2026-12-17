<template>
  <UiRichRadioButtonGroup
    v-if="hasDescription"
    class="backup-job-form-radio"
    accent="brand"
    :vertical="vertical || uiStore.isSmall"
    :disabled
    :disabled-reason
  >
    <template #label>
      <UiLabel accent="neutral" required>{{ label }}</UiLabel>
    </template>
    <UiRichRadioButton
      v-for="option of options"
      :key="option.value"
      v-model="model"
      accent="brand"
      :value="option.value"
      :description="option.description"
    >
      {{ option.label }}
    </UiRichRadioButton>
    <template v-if="slots.info" #info>
      <slot name="info" />
    </template>
  </UiRichRadioButtonGroup>
  <UiRadioButtonGroup
    v-else
    class="backup-job-form-radio"
    accent="brand"
    :gap="vertical || uiStore.isSmall ? 'narrow' : 'wide'"
    :vertical
    :disabled
    :disabled-reason
  >
    <template #label>
      <UiLabel accent="neutral" required>{{ label }}</UiLabel>
    </template>
    <UiRadioButton
      v-for="option of options"
      :key="option.value"
      v-model="model"
      class="radio-button"
      accent="brand"
      :value="option.value"
    >
      {{ option.label }}
    </UiRadioButton>
    <template v-if="slots.info" #info>
      <slot name="info" />
    </template>
  </UiRadioButtonGroup>
</template>

<script setup lang="ts" generic="TValue extends string">
import type { BackupJobFormOption } from '@/modules/backup-job/types/backup-job-form.type.ts'
import UiLabel from '@core/components/ui/label/UiLabel.vue'
import UiRadioButton from '@core/components/ui/radio-button/UiRadioButton.vue'
import UiRadioButtonGroup from '@core/components/ui/radio-button-group/UiRadioButtonGroup.vue'
import UiRichRadioButton from '@core/components/ui/rich-radio-button/UiRichRadioButton.vue'
import UiRichRadioButtonGroup from '@core/components/ui/rich-radio-button-group/UiRichRadioButtonGroup.vue'
import { useUiStore } from '@core/stores/ui.store.ts'
import { computed } from 'vue'

const { options } = defineProps<{
  label: string
  options: BackupJobFormOption<TValue>[]
  vertical?: boolean
  disabled?: boolean
  disabledReason?: string
}>()

const model = defineModel<TValue>({ required: true })

const slots = defineSlots<{
  info?(): any
}>()

const uiStore = useUiStore()

const hasDescription = computed(() => options.some(option => option.description !== undefined))
</script>

<style lang="postcss" scoped>
.backup-job-form-radio {
  :deep(.group.gap--wide) {
    flex-wrap: wrap;
    row-gap: 0.8rem;
  }

  .radio-button {
    white-space: nowrap;
  }
}
</style>
