<template>
  <div class="vm-backup-archive-restore-form-checkbox">
    <UiRichCheckbox v-model="model" :description="info" accent="brand">
      {{ label }}
    </UiRichCheckbox>
    <UiInfo v-if="errorMessage !== undefined" accent="danger" wrap>
      {{ errorMessage }}
    </UiInfo>
  </div>
</template>

<script lang="ts" setup>
import { formatErrorMessage } from '@/shared/utils/form-error-message.util.ts'
import type { InputWrapperMessage } from '@core/components/input-wrapper/VtsInputWrapper.vue'
import UiInfo from '@core/components/ui/info/UiInfo.vue'
import UiRichCheckbox from '@core/components/ui/rich-checkbox/UiRichCheckbox.vue'
import { computed } from 'vue'

const { error } = defineProps<{
  label: string
  info?: string
  error?: InputWrapperMessage
}>()

const model = defineModel<boolean>({ required: true })

const errorMessage = computed(() => formatErrorMessage(error))
</script>

<style lang="postcss" scoped>
.vm-backup-archive-restore-form-checkbox {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
}
</style>
