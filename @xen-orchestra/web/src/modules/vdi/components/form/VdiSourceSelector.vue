<template>
  <UiRadioButtonGroup
    accent="brand"
    gap="wide"
    :label="t('source')"
    :info="isImportRunning ? t('import-already-in-progress') : undefined"
  >
    <UiRadioButton v-model="model" :value="VDI_SOURCE.EMPTY" accent="brand">
      {{ t('empty') }}
    </UiRadioButton>
    <UiRadioButton v-model="model" :value="VDI_SOURCE.FILE" :disabled="isImportRunning" accent="brand">
      {{ t('file') }}
    </UiRadioButton>
    <UiRadioButton v-model="model" v-tooltip="t('coming-soon!')" disabled :value="VDI_SOURCE.URL" accent="brand">
      {{ t('url') }}
    </UiRadioButton>
  </UiRadioButtonGroup>
</template>

<script lang="ts" setup>
import type { VdiFormSource } from '@/modules/vdi/form/use-vdi-create-or-import-form.ts'
import { VDI_SOURCE } from '@/shared/constants.ts'
import UiRadioButton from '@core/components/ui/radio-button/UiRadioButton.vue'
import UiRadioButtonGroup from '@core/components/ui/radio-button-group/UiRadioButtonGroup.vue'
import { vTooltip } from '@core/directives/tooltip.directive.ts'
import { useI18n } from 'vue-i18n'

defineProps<{
  isImportRunning: boolean
}>()

const model = defineModel<VdiFormSource>({ required: true })

const { t } = useI18n()
</script>
