<template>
  <VtsInputWrapper :label :message="messages" wrap-message :disabled-reason>
    <UiInput
      v-model.number="model"
      accent="neutral"
      type="number"
      :required
      :disabled
      :suffix
      :min
      @blur="emit('blur')"
    />
  </VtsInputWrapper>
</template>

<script lang="ts" setup>
import type { InputWrapperMessage } from '@core/components/input-wrapper/VtsInputWrapper.vue'
import VtsInputWrapper from '@core/components/input-wrapper/VtsInputWrapper.vue'
import UiInput from '@core/components/ui/input/UiInput.vue'
import { mergeInputWrapperMessages } from '@core/utils/input-wrapper-message.util.ts'
import { computed } from 'vue'

const { info, warning, error, suffix } = defineProps<{
  label: string
  suffix?: string
  error?: InputWrapperMessage
  warning?: InputWrapperMessage
  info?: string
  required?: boolean
  disabled?: boolean
  disabledReason?: string
  min?: number
}>()

const emit = defineEmits<{ blur: [] }>()

const model = defineModel<number>({ required: true })

const messages = computed(() => mergeInputWrapperMessages(info, warning, error))
</script>
