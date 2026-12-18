<template>
  <VtsActionButton
    variant="tertiary"
    accent="brand"
    icon="fa:plus"
    :hint="openCreateOrImportDrawerErrorMessage"
    :disabled="!canOpenCreateOrImportDrawer"
    :restricted="isOpenCreateOrImportDrawerRestricted"
    :busy="isCreatingVdi"
    @click="openCreateOrImportDrawer()"
  >
    {{ t('action:create-or-import-new-vdi') }}
  </VtsActionButton>
</template>

<script lang="ts" setup>
import { useVdiCreateOrImport } from '@/modules/vdi/composables/use-vdi-create-or-import.composable.ts'
import type { VdiFormTarget } from '@/modules/vdi/utils/vdi-form-target.util.ts'
import VtsActionButton from '@core/components/action-button/VtsActionButton.vue'
import { useI18n } from 'vue-i18n'

const { target } = defineProps<{
  target: VdiFormTarget
}>()

const { t } = useI18n()

const {
  openCreateOrImportDrawer,
  isCreatingVdi,
  canOpenCreateOrImportDrawer,
  openCreateOrImportDrawerErrorMessage,
  isOpenCreateOrImportDrawerRestricted,
} = useVdiCreateOrImport(() => target)
</script>
