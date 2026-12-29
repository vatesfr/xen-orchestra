<template>
  <FormCheckbox v-model="readOnly" :label="t('read-only')" />
  <FormCheckbox
    v-model="bootable"
    :label="t('bootable')"
    :disabled="bootableDisabledReason !== undefined"
    :disabled-reason="bootableDisabledReason"
  />
</template>

<script lang="ts" setup>
import FormCheckbox from '@/shared/components/form/FormCheckbox.vue'
import { useI18n } from 'vue-i18n'

defineProps<{
  bootableDisabledReason: string | undefined
}>()

const readOnly = defineModel<boolean>('readOnly', { required: true })

const bootable = defineModel<boolean>('bootable', { required: true })

const { t } = useI18n()
</script>
