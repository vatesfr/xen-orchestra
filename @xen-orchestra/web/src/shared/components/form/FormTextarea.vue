<template>
  <UiTextarea v-model.trim="model" :accent :disabled :disabled-reason :required :max-characters @blur="emit('blur')">
    {{ label }}
    <template v-if="info" #info>{{ info }}</template>
    <template v-if="messageContent !== undefined" #message>{{ messageContent }}</template>
  </UiTextarea>
</template>

<script setup lang="ts">
import { getFormFieldAccent } from '@/shared/utils/form-field-accent.util.ts'
import type { InputWrapperMessage } from '@core/components/input-wrapper/VtsInputWrapper.vue'
import UiTextarea from '@core/components/ui/text-area/UiTextarea.vue'
import { toArray } from '@core/utils/to-array.utils.ts'
import { computed } from 'vue'

const { edited, error, warning } = defineProps<{
  label: string
  edited?: boolean
  disabled?: boolean
  disabledReason?: string
  info?: string
  warning?: InputWrapperMessage
  error?: InputWrapperMessage
  required?: boolean
  maxCharacters?: number
}>()

const emit = defineEmits<{ blur: [] }>()

const model = defineModel<string>({ required: true })

const messageContent = computed(() => {
  const [firstMessage] = toArray(error ?? warning ?? [])

  return typeof firstMessage === 'string' ? firstMessage : firstMessage?.content
})

const accent = computed(() => {
  if (error !== undefined) {
    return 'danger'
  }

  if (warning !== undefined) {
    return 'warning'
  }

  return getFormFieldAccent(edited)
})
</script>
