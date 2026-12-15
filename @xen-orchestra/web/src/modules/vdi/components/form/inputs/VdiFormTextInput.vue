<template>
  <VtsInputWrapper :label :message="messages" wrap-message>
    <UiInput v-model.trim="model" accent="neutral" :required />
  </VtsInputWrapper>
</template>

<script lang="ts" setup>
import type { InputWrapperMessage } from '@core/components/input-wrapper/VtsInputWrapper.vue'
import VtsInputWrapper from '@core/components/input-wrapper/VtsInputWrapper.vue'
import UiInput from '@core/components/ui/input/UiInput.vue'
import { mergeInputWrapperMessages } from '@core/utils/input-wrapper-message.util.ts'
import { computed } from 'vue'

const { info, error } = defineProps<{
  label: string
  error?: InputWrapperMessage
  info?: string
  required?: boolean
}>()

const model = defineModel<string>({ required: true })

const messages = computed(() => mergeInputWrapperMessages(info, error))
</script>
