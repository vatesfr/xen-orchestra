<template>
  <UiRadioButtonGroup accent="brand" gap="wide" :label="t('source')">
    <UiRadioButton
      v-model="model"
      :value="VDI_SOURCE.EMPTY"
      :disabled="isEmptyRestricted"
      :disabled-reason="isEmptyRestricted ? t('permission-required') : undefined"
      accent="brand"
    >
      {{ t('empty') }}
    </UiRadioButton>
    <UiRadioButton
      v-model="model"
      :value="VDI_SOURCE.FILE"
      :disabled="isFileRestricted || isImportRunning"
      :disabled-reason="isFileRestricted ? t('permission-required') : undefined"
      accent="brand"
    >
      {{ t('file') }}
    </UiRadioButton>
    <UiRadioButton v-model="model" v-tooltip="t('coming-soon!')" disabled :value="VDI_SOURCE.URL" accent="brand">
      {{ t('url') }}
    </UiRadioButton>
    <template v-if="isImportRunning && !isFileRestricted" #info>
      <UiInfo accent="info" wrap>{{ t('import-already-in-progress') }}</UiInfo>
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

const { restrictedSources } = defineProps<{
  isImportRunning: boolean
  restrictedSources: VdiFormSource[]
}>()

const model = defineModel<VdiFormSource>({ required: true })

const { t } = useI18n()

const isEmptyRestricted = computed(() => restrictedSources.includes(VDI_SOURCE.EMPTY))

const isFileRestricted = computed(() => restrictedSources.includes(VDI_SOURCE.FILE))
</script>
