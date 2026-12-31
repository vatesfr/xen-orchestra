<template>
  <MenuItem accent="neutral" icon="action:download" :restricted="isExportVmRestricted" @click="exportVm()">
    {{ t('action:export') }}
  </MenuItem>
</template>

<script lang="ts" setup>
import { useVmExport } from '@/modules/vm/composables/use-vm-export.composable.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import MenuItem from '@core/components/menu/MenuItem.vue'
import { useI18n } from 'vue-i18n'

const { vm } = defineProps<{
  vm: FrontXoVm
}>()

const { t } = useI18n()

const { exportVm, isExportVmRestricted } = useVmExport(() => vm)
</script>
