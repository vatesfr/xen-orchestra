<template>
  <VtsInputWrapper :label :message="messages" wrap-message :disabled-reason>
    <UiInput v-model.trim="model" accent="neutral" :required :disabled :right-icon @blur="emit('blur')" />
  </VtsInputWrapper>
</template>

<script lang="ts" setup>
import type { InputWrapperMessage } from '@core/components/input-wrapper/VtsInputWrapper.vue'
import type { IconName } from '@core/icons'
import VtsInputWrapper from '@core/components/input-wrapper/VtsInputWrapper.vue'
import UiInput from '@core/components/ui/input/UiInput.vue'
import { mergeInputWrapperMessages } from '@core/utils/input-wrapper-message.util.ts'
import { computed } from 'vue'

const { info, warning, error } = defineProps<{
  label: string
  info?: string
  warning?: InputWrapperMessage
  error?: InputWrapperMessage
  required?: boolean
  disabled?: boolean
  disabledReason?: string
  rightIcon?: IconName
}>()

const emit = defineEmits<{ blur: [] }>()

const model = defineModel<string>({ required: true })

const messages = computed(() => mergeInputWrapperMessages(info, warning, error))
</script>
