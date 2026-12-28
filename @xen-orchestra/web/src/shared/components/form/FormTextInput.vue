<template>
  <VtsInputWrapper :label :message="messages" wrap-message :disabled-reason>
    <UiInput v-model.trim="model" :accent :type :required :disabled :placeholder :prefix @blur="emit('blur')" />
  </VtsInputWrapper>
</template>

<script lang="ts" setup>
import { getFormFieldAccent } from '@/shared/utils/form-field-accent.util.ts'
import type { InputWrapperMessage } from '@core/components/input-wrapper/VtsInputWrapper.vue'
import type { InputType } from '@core/components/ui/input/UiInput.vue'
import VtsInputWrapper from '@core/components/input-wrapper/VtsInputWrapper.vue'
import UiInput from '@core/components/ui/input/UiInput.vue'
import { mergeInputWrapperMessages } from '@core/utils/input-wrapper-message.util.ts'
import { computed } from 'vue'

const { info, error, edited } = defineProps<{
  label: string
  info?: string
  error?: InputWrapperMessage
  required?: boolean
  disabled?: boolean
  disabledReason?: string
  placeholder?: string
  prefix?: string
  type?: InputType
  edited?: boolean
}>()

const emit = defineEmits<{ blur: [] }>()

const model = defineModel<string>({ required: true })

const messages = computed(() => mergeInputWrapperMessages(info, error))

const accent = computed(() => getFormFieldAccent(edited))
</script>
