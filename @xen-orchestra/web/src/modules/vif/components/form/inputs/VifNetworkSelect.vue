<template>
  <VtsInputWrapper :label="t('network')" :message="error" :disabled-reason="disabledReason">
    <VtsSelect :id accent="neutral">
      <template v-if="slots.option" #default="slotProps">
        <slot name="option" v-bind="slotProps" />
      </template>
    </VtsSelect>
  </VtsInputWrapper>
</template>

<script lang="ts" setup>
import type { IconName } from '@core/icons'
import type { FormOption, FormSelectId } from '@core/packages/form-select'
import VtsInputWrapper, { type InputWrapperMessage } from '@core/components/input-wrapper/VtsInputWrapper.vue'
import VtsSelect from '@core/components/select/VtsSelect.vue'
import { useI18n } from 'vue-i18n'

export type VifNetworkSelectOption = FormOption<{ icon?: IconName }>

defineProps<{
  id: FormSelectId
  error?: InputWrapperMessage
  disabledReason?: string
}>()

const slots = defineSlots<{
  option?(props: { option: VifNetworkSelectOption }): any
}>()

const { t } = useI18n()
</script>
