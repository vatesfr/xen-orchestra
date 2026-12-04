<template>
  <VtsActionButton
    variant="tertiary"
    accent="brand"
    :busy="isMigratingVms"
    :disabled="isDisabled"
    icon="fa:route"
    :hint="disabledReason"
    @click="migrateVms()"
  >
    {{ t('action:migrate') }}
  </VtsActionButton>
</template>

<script lang="ts" setup>
import type { XenApiVm } from '@/libs/xen-api/xen-api.types.ts'
import { useVmMigrate } from '@/modules/vm/composables/vm-migrate.composable.ts'
import { useVmStore } from '@/stores/xen-api/vm.store.ts'
import VtsActionButton from '@core/components/action-button/VtsActionButton.vue'
import { useDisabled } from '@core/composables/disabled.composable.ts'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { selectedRefs, isSingleAction } = defineProps<{
  selectedRefs: XenApiVm['$ref'][]
  isSingleAction?: boolean
}>()

const { t } = useI18n()

const { getByOpaqueRefs } = useVmStore().subscribe()

const { migrateVms, canMigrateVms, isMigratingVms } = useVmMigrate(() => getByOpaqueRefs(selectedRefs))

const isDisabled = useDisabled(() => !canMigrateVms.value && !isMigratingVms.value)

const disabledReason = computed(() =>
  selectedRefs.length > 0 && !canMigrateVms.value
    ? t(isSingleAction ? 'this-vm-cant-be-migrated' : 'no-selected-vm-can-be-migrated')
    : undefined
)
</script>
