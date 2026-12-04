<template>
  <MenuItem accent="neutral" icon="action:download" @click="exportVdi()">
    {{ t('action:export-content') }}
  </MenuItem>
</template>

<script lang="ts" setup>
import type { XenApiVdi } from '@/libs/xen-api/xen-api.types.ts'
import { useVdiExport } from '@/modules/vdi/composables/use-vdi-export.composable.ts'
import MenuItem from '@core/components/menu/MenuItem.vue'
import { useI18n } from 'vue-i18n'

const { vdi } = defineProps<{
  vdi: XenApiVdi
}>()

const { t } = useI18n()

const { exportVdi } = useVdiExport(() => vdi)
</script>
