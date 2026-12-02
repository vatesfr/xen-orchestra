<template>
  <VtsInputWrapper :label :message="mergeInputWrapperMessages(error, warning)" wrap-message>
    <VtsSelect :id accent="neutral">
      <template #default="{ option }">
        <VtsOption :option>
          <span class="select-option">
            <VtsIcon v-if="getIcon(option)" :name="getIcon(option)" size="medium" />
            {{ option.properties.label }}
          </span>
        </VtsOption>
      </template>
    </VtsSelect>
  </VtsInputWrapper>
</template>

<script lang="ts" setup>
import type { InputWrapperMessage } from '@core/components/input-wrapper/VtsInputWrapper.vue'
import type { IconName } from '@core/icons'
import type { FormOption, FormSelectId } from '@core/packages/form-select'
import VtsIcon from '@core/components/icon/VtsIcon.vue'
import VtsInputWrapper from '@core/components/input-wrapper/VtsInputWrapper.vue'
import VtsOption from '@core/components/select/VtsOption.vue'
import VtsSelect from '@core/components/select/VtsSelect.vue'
import { mergeInputWrapperMessages } from '@core/utils/input-wrapper-message.util.ts'

defineProps<{
  id: FormSelectId
  label: string
  error?: InputWrapperMessage
  warning?: InputWrapperMessage
}>()

const getIcon = (option: FormOption) => option.properties.icon as IconName | undefined
</script>

<style lang="postcss" scoped>
.select-option {
  display: inline-flex;
  align-items: center;
  gap: 0.8rem;
}
</style>
