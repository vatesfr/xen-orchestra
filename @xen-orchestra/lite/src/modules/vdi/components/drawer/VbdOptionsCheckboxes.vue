<template>
  <UiCheckbox
    v-model="readOnly"
    accent="brand"
    :disabled="readOnlyDisabledReason !== undefined"
    :disabled-reason="readOnlyDisabledReason"
  >
    {{ t('read-only') }}
  </UiCheckbox>
  <UiCheckbox v-model="bootable" accent="brand" :disabled="!isPv">
    {{ t('bootable') }}
    <template #info>{{ t('pv-vms-only') }}</template>
  </UiCheckbox>
</template>

<script lang="ts" setup>
import UiCheckbox from '@core/components/ui/checkbox/UiCheckbox.vue'
import { useI18n } from 'vue-i18n'

defineProps<{
  isPv: boolean
  readOnlyDisabledReason?: string
}>()

const readOnly = defineModel<boolean>('readOnly', { required: true })
const bootable = defineModel<boolean>('bootable', { required: true })

const { t } = useI18n()
</script>
