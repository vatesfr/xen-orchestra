<template>
  <!-- An imported VDI is always attached read-write: the import endpoint has no read-only option -->
  <FormCheckbox :model-value="false" :label="t('read-only')" disabled />
</template>

<script lang="ts" setup>
import FormCheckbox from '@/shared/components/form/FormCheckbox.vue'
import { useI18n } from 'vue-i18n'

const { t } = useI18n()
</script>
