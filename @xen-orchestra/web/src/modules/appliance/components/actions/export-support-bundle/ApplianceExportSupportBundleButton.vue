<template>
  <UiButton
    :busy="isExportingSupportBundle"
    accent="brand"
    left-icon="action:download"
    size="small"
    variant="secondary"
    @click="openExportSupportBundleDrawer()"
  >
    {{ t('action:export-support-bundle') }}
  </UiButton>
</template>

<script lang="ts" setup>
import { useExportSupportBundle } from '@/modules/appliance/composables/use-export-support-bundle.composable.ts'
import UiButton from '@core/components/ui/button/UiButton.vue'
import { useI18n } from 'vue-i18n'

const { t } = useI18n()

const { openExportSupportBundleDrawer, isExportingSupportBundle } = useExportSupportBundle()
</script>
