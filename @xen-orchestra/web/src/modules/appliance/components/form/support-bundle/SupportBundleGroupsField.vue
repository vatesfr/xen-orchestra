<template>
  <UiCheckboxGroup :accent vertical>
    <UiCheckbox v-for="option of options" :key="option.value" v-model="model" :accent :value="option.value">
      {{ option.label }}
    </UiCheckbox>
    <template v-if="errorMessage !== undefined" #info>
      <UiInfo accent="danger" wrap>{{ errorMessage }}</UiInfo>
    </template>
  </UiCheckboxGroup>
</template>

<script lang="ts" setup>
import type { SupportBundleGroup } from '@/modules/appliance/types/support-bundle.type.ts'
import { formatErrorMessage } from '@/shared/utils/form-error-message.util.ts'
import type { InputWrapperMessage } from '@core/components/input-wrapper/VtsInputWrapper.vue'
import UiCheckbox from '@core/components/ui/checkbox/UiCheckbox.vue'
import UiCheckboxGroup from '@core/components/ui/checkbox-group/UiCheckboxGroup.vue'
import UiInfo from '@core/components/ui/info/UiInfo.vue'
import { computed } from 'vue'

const { error } = defineProps<{
  options: { value: SupportBundleGroup; label: string }[]
  error?: InputWrapperMessage
}>()

const model = defineModel<SupportBundleGroup[]>({ required: true })

const errorMessage = computed(() => formatErrorMessage(error))

const accent = computed(() => (errorMessage.value !== undefined ? 'danger' : 'brand'))
</script>
