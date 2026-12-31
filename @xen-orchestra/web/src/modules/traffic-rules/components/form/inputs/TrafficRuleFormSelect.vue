<template>
  <VtsInputWrapper :label :message="messages" wrap-message :disabled-reason>
    <VtsSelect :id accent="neutral">
      <template v-if="slots.option" #default="slotProps">
        <slot name="option" v-bind="slotProps" />
      </template>
    </VtsSelect>
  </VtsInputWrapper>
</template>

<script lang="ts" setup>
import type { InputWrapperMessage } from '@core/components/input-wrapper/VtsInputWrapper.vue'
import type { Status } from '@core/components/status/VtsStatus.vue'
import type { IconName } from '@core/icons'
import type { FormOption, FormSelectId } from '@core/packages/form-select'
import VtsInputWrapper from '@core/components/input-wrapper/VtsInputWrapper.vue'
import VtsSelect from '@core/components/select/VtsSelect.vue'
import { mergeInputWrapperMessages } from '@core/utils/input-wrapper-message.util.ts'
import { computed } from 'vue'

export type TrafficRuleFormSelectOption = FormOption<{
  icon?: IconName
  iconTooltip?: string
  status?: Status
}>

const { info, warning, error } = defineProps<{
  id: FormSelectId
  label: string
  info?: string
  warning?: InputWrapperMessage
  error?: InputWrapperMessage
  disabledReason?: string
}>()

const slots = defineSlots<{
  option?(props: { option: TrafficRuleFormSelectOption }): any
}>()

const messages = computed(() => mergeInputWrapperMessages(info, warning, error))
</script>
