<template>
  <VtsActionButton
    :hint="migrateVdiErrorMessage"
    variant="tertiary"
    accent="brand"
    icon="action:migrate"
    :disabled="!canMigrateVdi"
    :busy="isMigratingVdi"
    @click="migrateVdi()"
  >
    {{ t('action:migrate-vdi-on-sr') }}
  </VtsActionButton>
</template>

<script lang="ts" setup>
import type { XenApiVdi, XenApiVm } from '@/libs/xen-api/xen-api.types.ts'
import { useVdiMigrate } from '@/modules/vdi/composables/use-vdi-migrate.composable.ts'
import VtsActionButton from '@core/components/action-button/VtsActionButton.vue'
import { useI18n } from 'vue-i18n'

const { vdi, vm } = defineProps<{
  vdi: XenApiVdi
  vm: XenApiVm
}>()

const { t } = useI18n()

const { migrateVdi, canMigrateVdi, isMigratingVdi, migrateVdiErrorMessage } = useVdiMigrate(
  () => vdi,
  () => vm
)
</script>
