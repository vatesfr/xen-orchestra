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
import { useVmMigrationBlockerMessage } from '@/modules/vm/composables/vm-migration-blocker-message.composable.ts'
import VtsActionButton from '@core/components/action-button/VtsActionButton.vue'
import { useDisabled } from '@core/composables/disabled.composable.ts'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { vm } = defineProps<{
  vm: XenApiVm
}>()

const { t } = useI18n()

const { migrateVms, canMigrateVms, isMigratingVms } = useVmMigrate(() => [vm])

const { getVmMigrationBlockerMessage } = useVmMigrationBlockerMessage()

const isDisabled = useDisabled(() => !canMigrateVms.value && !isMigratingVms.value)

const disabledReason = computed(() => getVmMigrationBlockerMessage(vm))
</script>
