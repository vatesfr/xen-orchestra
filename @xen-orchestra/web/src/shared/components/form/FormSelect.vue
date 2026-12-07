<template>
  <VtsInputWrapper :label :message="messages" wrap-message :disabled-reason>
    <VtsSelect :id accent="neutral">
      <template v-if="slots.option" #default="slotProps">
        <slot name="option" v-bind="slotProps" />
      </template>
    </VtsSelect>
  </VtsInputWrapper>
</template>

<script generic="TSelectId extends FormSelectId" lang="ts" setup>
import type { InputWrapperMessage } from '@core/components/input-wrapper/VtsInputWrapper.vue'
import type { FormSelectId, FormSelectIdToOption } from '@core/packages/form-select'
import VtsInputWrapper from '@core/components/input-wrapper/VtsInputWrapper.vue'
import VtsSelect from '@core/components/select/VtsSelect.vue'
import { mergeInputWrapperMessages } from '@core/utils/input-wrapper-message.util.ts'
import { computed } from 'vue'

const { info, error, warning } = defineProps<{
  id: TSelectId
  label: string
  info?: string
  error?: InputWrapperMessage
  warning?: InputWrapperMessage
  disabledReason?: string
}>()

const slots = defineSlots<{
  option?(props: { option: FormSelectIdToOption<TSelectId> }): any
}>()

const messages = computed(() => mergeInputWrapperMessages(info, error, warning))
</script>
