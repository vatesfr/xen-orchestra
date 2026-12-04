<template>
  <MenuItem accent="neutral" icon="action:import-export">
    {{ t('action:import-export') }}
    <template #submenu>
      <VdiExportButton :vdi />
    </template>
  </MenuItem>
</template>

<script lang="ts" setup>
import type { XenApiVdi } from '@/libs/xen-api/xen-api.types.ts'
import VdiExportButton from '@/modules/vdi/components/actions/import-export/export/VdiExportButton.vue'
import MenuItem from '@core/components/menu/MenuItem.vue'
import { useI18n } from 'vue-i18n'

const { vdi } = defineProps<{
  vdi: XenApiVdi
}>()

const { t } = useI18n()
</script>
