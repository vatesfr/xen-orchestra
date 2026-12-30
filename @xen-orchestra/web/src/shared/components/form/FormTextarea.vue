<template>
  <UiTextarea v-model.trim="model" :accent :required :disabled :disabled-reason>
    {{ label }}

    <template v-if="errorMessage !== undefined" #message>{{ errorMessage }}</template>
  </UiTextarea>
</template>

<script setup lang="ts">
import { getFormFieldAccent } from '@/shared/utils/form-field-accent.util.ts'
import type { InputWrapperMessage } from '@core/components/input-wrapper/VtsInputWrapper.vue'
import UiTextarea from '@core/components/ui/text-area/UiTextarea.vue'
import { computed } from 'vue'

const { error, edited } = defineProps<{
  label: string
  error?: InputWrapperMessage
  required?: boolean
  edited?: boolean
  disabled?: boolean
  disabledReason?: string
}>()

const model = defineModel<string>({ required: true })

const errorMessage = computed(() => {
  const first = Array.isArray(error) ? error[0] : error
  return typeof first === 'object' ? first.content : first
})

const accent = computed(() => (errorMessage.value !== undefined ? 'danger' : getFormFieldAccent(edited)))
</script>
