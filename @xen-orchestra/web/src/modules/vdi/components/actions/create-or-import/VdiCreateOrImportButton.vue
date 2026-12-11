<template>
  <MenuItem
    v-tooltip="!canOpenCreateOrImportDrawer && openCreateOrImportDrawerErrorMessage"
    accent="neutral"
    icon="fa:plus"
    :disabled="!canOpenCreateOrImportDrawer"
    :busy="isCreatingVdi"
    @click="openCreateOrImportDrawer()"
  >
    {{ t('action:create-or-import-new-vdi') }}
  </MenuItem>
</template>

<script lang="ts" setup>
import { useVdiCreateOrImport } from '@/modules/vdi/composables/use-vdi-create-or-import.composable.ts'
import type { VdiFormTarget } from '@/modules/vdi/utils/vdi-form-target.util.ts'
import MenuItem from '@core/components/menu/MenuItem.vue'
import { vTooltip } from '@core/directives/tooltip.directive.ts'
import { useI18n } from 'vue-i18n'

const { target } = defineProps<{
  target: VdiFormTarget
}>()

const { t } = useI18n()

const { openCreateOrImportDrawer, isCreatingVdi, canOpenCreateOrImportDrawer, openCreateOrImportDrawerErrorMessage } =
  useVdiCreateOrImport(() => target)
</script>
