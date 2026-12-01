<template>
  <!-- An imported VDI is always attached read-write: the import endpoint has no read-only option -->
  <UiCheckbox :model-value="false" accent="brand" disabled>
    {{ t('read-only') }}
  </UiCheckbox>
</template>

<script lang="ts" setup>
import UiCheckbox from '@core/components/ui/checkbox/UiCheckbox.vue'
import { useI18n } from 'vue-i18n'

const { t } = useI18n()
</script>
