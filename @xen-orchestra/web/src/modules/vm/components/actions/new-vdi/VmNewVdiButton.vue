<template>
  <MenuItem :busy="isCreatingVdi" accent="neutral" icon="fa:plus" @click="openCreateOrImportDrawer()">
    {{ t('action:create-or-import-new-vdi') }}
  </MenuItem>
</template>

<script lang="ts" setup>
import { useVdiCreateOrImport } from '@/modules/vdi/composables/use-vdi-create-or-import.composable.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import MenuItem from '@core/components/menu/MenuItem.vue'
import { useI18n } from 'vue-i18n'

const { vm } = defineProps<{
  vm: FrontXoVm
}>()

const { t } = useI18n()

const { openCreateOrImportDrawer, isCreatingVdi } = useVdiCreateOrImport(() => ({ vm }))
</script>
