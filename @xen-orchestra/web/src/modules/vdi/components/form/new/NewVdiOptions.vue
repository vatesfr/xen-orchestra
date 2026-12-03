<template>
  <FormCheckbox v-model="readOnly" :label="t('read-only')" />
  <FormCheckbox
    v-model="bootable"
    :label="t('bootable')"
    :disabled="!isPv"
    :disabled-reason="!isPv ? t('pv-vms-only') : undefined"
  />
</template>

<script lang="ts" setup>
import FormCheckbox from '@/shared/components/form/FormCheckbox.vue'
import { useI18n } from 'vue-i18n'

defineProps<{
  isPv: boolean
}>()

const readOnly = defineModel<boolean>('readOnly', { required: true })

const bootable = defineModel<boolean>('bootable', { required: true })

const { t } = useI18n()
</script>
