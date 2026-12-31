<template>
  <UiRichCheckbox
    :model-value
    :description
    :disabled
    :disabled-reason
    :tag
    accent="brand"
    @update:model-value="value => emit('update:modelValue', value === true)"
  >
    <slot />
  </UiRichCheckbox>
</template>

<script lang="ts" setup>
import UiRichCheckbox from '@core/components/ui/rich-checkbox/UiRichCheckbox.vue'

defineOptions({ inheritAttrs: false })

defineProps<{
  modelValue: boolean | undefined
  description?: string
  disabled?: boolean
  disabledReason?: string
  tag?: string
}>()

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
}>()

defineSlots<{
  default(): any
}>()
</script>
