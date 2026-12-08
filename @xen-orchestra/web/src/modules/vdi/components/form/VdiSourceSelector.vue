<template>
  <UiRadioButtonGroup accent="brand" gap="wide" :label="t('source')">
    <UiRadioButton v-model="model" :value="VDI_SOURCE.EMPTY" accent="brand">
      {{ t('empty') }}
    </UiRadioButton>
    <UiRadioButton v-model="model" :value="VDI_SOURCE.FILE" :disabled="isImportRunning" accent="brand">
      {{ t('file') }}
    </UiRadioButton>
    <UiRadioButton v-model="model" v-tooltip="t('coming-soon!')" disabled :value="VDI_SOURCE.URL" accent="brand">
      {{ t('url') }}
    </UiRadioButton>
    <template v-if="info !== undefined" #info>
      <UiInfo accent="info" wrap>{{ info }}</UiInfo>
    </template>
  </UiRadioButtonGroup>
</template>

<script lang="ts" setup>
import type { VdiFormSource } from '@/modules/vdi/form/use-vdi-create-or-import-form.ts'
import { VDI_SOURCE } from '@/shared/constants.ts'
import UiInfo from '@core/components/ui/info/UiInfo.vue'
import UiRadioButton from '@core/components/ui/radio-button/UiRadioButton.vue'
import UiRadioButtonGroup from '@core/components/ui/radio-button-group/UiRadioButtonGroup.vue'
import { vTooltip } from '@core/directives/tooltip.directive.ts'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { isImportRunning } = defineProps<{
  isImportRunning: boolean
}>()

const model = defineModel<VdiFormSource>({ required: true })

const { t } = useI18n()

const info = computed(() => {
  if (isImportRunning) {
    return t('import-already-in-progress')
  }

  if (model.value === VDI_SOURCE.FILE) {
    return t('import-may-take-a-while')
  }

  return undefined
})
</script>
