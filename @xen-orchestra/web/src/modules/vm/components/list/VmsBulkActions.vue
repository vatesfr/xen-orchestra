<template>
  <VtsTableBulkActions :actions="bulkActions" />
</template>

<script lang="ts" setup>
import { useVdfAvailability } from '@/modules/vdf/composables/vdf-availability.composable.ts'
import { useVdfQuarantine } from '@/modules/vdf/composables/vdf-quarantine.composable.ts'
import { useVmBulkPowerStateActions } from '@/modules/vm/composables/use-vm-bulk-power-state-actions.composable.ts'
import { useVmDelete } from '@/modules/vm/composables/use-vm-delete.composable.ts'
import { useVmEdit } from '@/modules/vm/composables/use-vm-edit.composable.ts'
import { useXoVmSnapshotJob } from '@/modules/vm/jobs/xo-vm-snapshot.job.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import VtsTableBulkActions, { type TableBulkAction } from '@core/components/table/VtsTableBulkActions.vue'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { vms } = defineProps<{
  vms: FrontXoVm[]
}>()

const { t } = useI18n()

const { powerStateActions } = useVmBulkPowerStateActions(() => vms)

const {
  run: snapshotVms,
  canRun: canSnapshotVms,
  isRunning: isSnapshottingVms,
  errorMessage: snapshotVmsErrorMessage,
  isRestricted: isSnapshotVmsRestricted,
} = useXoVmSnapshotJob(() => vms)

const { deleteVms, canDeleteVms, isDeletingVms, deleteVmsErrorMessage, isDeleteVmsRestricted } = useVmDelete(() => vms)

const { editVm, canEditVm, isEditingVm, editVmErrorMessage, isEditVmRestricted } = useVmEdit(() =>
  vms.length === 1 ? vms[0] : undefined
)

const { isVdfEnabled, hasVdfAgent } = useVdfAvailability()
const { bulkQuarantineActions } = useVdfQuarantine(() => {
  const pool = vms[0]?.$pool
  return vms.every(vm => vm.$pool === pool) ? pool : undefined
})

const isSelectionEmpty = computed(() => vms.length === 0)

const getHint = (errorMessage?: string) => (isSelectionEmpty.value ? t('no-vm-selected') : errorMessage)

const getEditHint = () => (vms.length > 1 ? t('select-only-one-vm') : getHint(editVmErrorMessage.value))

const bulkActions = computed<TableBulkAction[]>(() => [
  {
    label: t('action:change-state'),
    icon: 'action:change-state',
    disabled: isSelectionEmpty.value,
    hint: getHint(),
    children: powerStateActions.value,
    pinned: true,
  },
  {
    label: t('action:edit'),
    icon: 'action:edit',
    onClick: () => editVm(),
    disabled: !canEditVm.value,
    restricted: isEditVmRestricted.value,
    busy: isEditingVm.value,
    hint: getEditHint(),
  },
  {
    label: t('snapshot'),
    icon: 'action:snapshot',
    onClick: () => snapshotVms(),
    disabled: !canSnapshotVms.value,
    restricted: isSnapshotVmsRestricted.value,
    busy: isSnapshottingVms.value,
    hint: getHint(snapshotVmsErrorMessage.value),
  },
  ...(isVdfEnabled.value && vms.some(vm => hasVdfAgent(vm.$pool)) ? bulkQuarantineActions(vms) : []),
  {
    label: t('action:delete'),
    icon: 'action:delete',
    onClick: () => deleteVms(),
    disabled: !canDeleteVms.value,
    restricted: isDeleteVmsRestricted.value,
    busy: isDeletingVms.value,
    hint: getHint(deleteVmsErrorMessage.value),
    accent: 'danger',
    pinned: true,
  },
])
</script>
