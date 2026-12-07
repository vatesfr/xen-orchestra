<template>
  <VtsInputWrapper :label :message="messages" wrap-message :disabled-reason>
    <UiInput
      v-model.trim="model"
      accent="neutral"
      :type
      :required
      :disabled
      :placeholder
      :prefix
      @blur="emit('blur')"
    />
  </VtsInputWrapper>
</template>

<script lang="ts" setup>
import type { InputWrapperMessage } from '@core/components/input-wrapper/VtsInputWrapper.vue'
import type { InputType } from '@core/components/ui/input/UiInput.vue'
import VtsInputWrapper from '@core/components/input-wrapper/VtsInputWrapper.vue'
import UiInput from '@core/components/ui/input/UiInput.vue'
import { mergeInputWrapperMessages } from '@core/utils/input-wrapper-message.util.ts'
import { computed } from 'vue'

const { info, error } = defineProps<{
  label: string
  info?: string
  error?: InputWrapperMessage
  required?: boolean
  disabled?: boolean
  disabledReason?: string
  placeholder?: string
  prefix?: string
  type?: InputType
}>()

const emit = defineEmits<{ blur: [] }>()

const model = defineModel<string>({ required: true })

const messages = computed(() => mergeInputWrapperMessages(info, error))
</script>
