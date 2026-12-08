<template>
  <VtsTableBulkActions :actions="bulkActions" />
</template>

<script lang="ts" setup>
import { useVmCopyJob } from '@/jobs/vm-copy.job.ts'
import { useVmSnapshotJob } from '@/jobs/vm-snapshot.job.ts'
import type { XenApiVm } from '@/libs/xen-api/xen-api.types.ts'
import { useVmBulkExportActions } from '@/modules/vm/composables/vm-bulk-export-actions.composable.ts'
import { useVmDelete } from '@/modules/vm/composables/vm-delete.composable.ts'
import { useVmMigrate } from '@/modules/vm/composables/vm-migrate.composable.ts'
import { useVmPowerStateActions } from '@/modules/vm/composables/vm-power-state-actions.composable.ts'
import VtsTableBulkActions, { type TableBulkAction } from '@core/components/table/VtsTableBulkActions.vue'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { vms } = defineProps<{
  vms: XenApiVm[]
}>()

const { t } = useI18n()

const { actions: powerStateActions } = useVmPowerStateActions(() => vms)

const { migrateVms, canMigrateVms, isMigratingVms, migrateVmsErrorMessage } = useVmMigrate(() => vms)

const {
  run: copyVms,
  canRun: canCopyVms,
  isRunning: isCopyingVms,
  errorMessage: copyVmsErrorMessage,
} = useVmCopyJob(() => vms)

const {
  run: snapshotVms,
  canRun: canSnapshotVms,
  isRunning: isSnapshottingVms,
  errorMessage: snapshotVmsErrorMessage,
} = useVmSnapshotJob(() => vms)

const { exportActions } = useVmBulkExportActions(() => vms)

const { deleteVms, canDeleteVms, isDeletingVms, deleteVmsErrorMessage } = useVmDelete(() => vms)

const isSelectionEmpty = computed(() => vms.length === 0)

const getHint = (errorMessage?: string) => (isSelectionEmpty.value ? t('no-vm-selected') : errorMessage)

const bulkActions = computed<TableBulkAction[]>(() => [
  {
    label: t('action:change-state'),
    icon: 'action:change-state',
    disabled: isSelectionEmpty.value,
    hint: getHint(),
    children: Object.values(powerStateActions.value),
    pinned: true,
  },
  {
    label: t('action:migrate'),
    icon: 'action:migrate',
    onClick: () => migrateVms(),
    disabled: !canMigrateVms.value,
    busy: isMigratingVms.value,
    hint: getHint(migrateVmsErrorMessage.value),
  },
  {
    label: t('action:copy'),
    icon: 'action:duplicate',
    onClick: () => copyVms({ detached: true }),
    disabled: !canCopyVms.value,
    busy: isCopyingVms.value,
    hint: getHint(copyVmsErrorMessage.value),
  },
  {
    label: t('snapshot'),
    icon: 'action:snapshot',
    onClick: () => snapshotVms({ detached: true }),
    disabled: !canSnapshotVms.value,
    busy: isSnapshottingVms.value,
    hint: getHint(snapshotVmsErrorMessage.value),
  },
  {
    label: t('action:export'),
    icon: 'fa:file-export',
    disabled: isSelectionEmpty.value,
    hint: getHint(),
    children: exportActions.value,
  },
  {
    label: t('action:delete'),
    icon: 'action:delete',
    onClick: () => deleteVms(),
    disabled: !canDeleteVms.value,
    busy: isDeletingVms.value,
    hint: getHint(deleteVmsErrorMessage.value),
    accent: 'danger',
    pinned: true,
  },
])
</script>
