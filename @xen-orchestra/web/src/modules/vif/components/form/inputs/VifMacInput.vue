<template>
  <VtsInputWrapper :label="t('mac-address')" :message="messages" :disabled-reason="disabledReason" wrap-message>
    <UiInput
      v-model.trim="model"
      accent="neutral"
      :required
      :disabled
      :placeholder="required ? undefined : t('auto-generated')"
    />
  </VtsInputWrapper>
</template>

<script lang="ts" setup>
import VtsInputWrapper, { type InputWrapperMessage } from '@core/components/input-wrapper/VtsInputWrapper.vue'
import UiInput from '@core/components/ui/input/UiInput.vue'
import { mergeInputWrapperMessages } from '@core/utils/input-wrapper-message.util.ts'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { info, error } = defineProps<{
  error?: InputWrapperMessage
  info?: string
  required?: boolean
  disabled?: boolean
  disabledReason?: string
}>()

const model = defineModel<string>({ required: true })

const { t } = useI18n()

const messages = computed(() => mergeInputWrapperMessages(info, error))
</script>
