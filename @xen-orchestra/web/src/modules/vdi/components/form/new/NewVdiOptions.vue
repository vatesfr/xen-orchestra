<template>
  <UiCheckbox v-model="readOnly" accent="brand">
    {{ t('read-only') }}
  </UiCheckbox>
  <div>
    <UiCheckbox
      v-model="bootable"
      accent="brand"
      :disabled="!isPv"
      :disabled-reason="!isPv ? t('pv-vms-only') : undefined"
    >
      {{ t('bootable') }}
    </UiCheckbox>
  </div>
</template>

<script lang="ts" setup>
import UiCheckbox from '@core/components/ui/checkbox/UiCheckbox.vue'
import { useI18n } from 'vue-i18n'

defineProps<{
  isPv: boolean
}>()

const readOnly = defineModel<boolean>('readOnly', { required: true })

const bootable = defineModel<boolean>('bootable', { required: true })

const { t } = useI18n()
</script>
