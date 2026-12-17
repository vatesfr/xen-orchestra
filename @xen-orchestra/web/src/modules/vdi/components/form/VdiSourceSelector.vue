<template>
  <UiRadioButtonGroup accent="brand" gap="wide" :label="t('source')">
    <UiRadioButton
      v-for="option of options"
      :key="option.value"
      v-model="model"
      :value="option.value"
      :disabled="option.disabled"
      :disabled-reason="option.disabledReason"
      accent="brand"
    >
      {{ option.label }}
    </UiRadioButton>
    <template v-if="isFileImportBlockedByRunningOne" #info>
      <UiInfo accent="info" wrap>{{ t('import-already-in-progress') }}</UiInfo>
    </template>
  </UiRadioButtonGroup>
</template>

<script lang="ts" setup>
import type { VdiFormSource, VdiSourceDisabledReasons } from '@/modules/vdi/form/use-vdi-create-or-import-form.ts'
import { VDI_SOURCE } from '@/shared/constants.ts'
import UiInfo from '@core/components/ui/info/UiInfo.vue'
import UiRadioButton from '@core/components/ui/radio-button/UiRadioButton.vue'
import UiRadioButtonGroup from '@core/components/ui/radio-button-group/UiRadioButtonGroup.vue'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { disabledReasons, isImportRunning } = defineProps<{
  disabledReasons: VdiSourceDisabledReasons
  isImportRunning: boolean
}>()

const model = defineModel<VdiFormSource>({ required: true })

const { t } = useI18n()

const options = computed(() =>
  [
    { value: VDI_SOURCE.EMPTY, label: t('empty') },
    // A running import only holds back another file import
    { value: VDI_SOURCE.FILE, label: t('file'), isBlocked: isImportRunning },
    { value: VDI_SOURCE.URL, label: t('url') },
  ].map(({ value, label, isBlocked = false }) => ({
    value,
    label,
    disabledReason: disabledReasons[value],
    disabled: isBlocked || disabledReasons[value] !== undefined,
  }))
)

// A source that cannot be picked anyway is not waiting for the running import
const isFileImportBlockedByRunningOne = computed(() => isImportRunning && disabledReasons.file === undefined)
</script>
