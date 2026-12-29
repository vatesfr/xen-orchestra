import { useVmExportJob } from '@/jobs/vm-export.job.ts'
import { areSomeVmOperationAllowed, exportVmsAsCsvFile, exportVmsAsJsonFile, isVmOperationPending } from '@/libs/vm.ts'
import { VM_COMPRESSION_TYPE, VM_OPERATION } from '@/libs/xen-api/xen-api.enums.ts'
import type { XenApiVm } from '@/libs/xen-api/xen-api.types.ts'
import type { LeafActionItem } from '@core/components/menu/VtsActionsMenu.vue'
import { useOverlay } from '@core/packages/overlay/use-overlay.ts'
import { toComputed } from '@core/utils/to-computed.util.ts'
import { computed, type MaybeRefOrGetter, ref } from 'vue'
import { useI18n } from 'vue-i18n'

export function useVmBulkExportActions(rawVms: MaybeRefOrGetter<XenApiVm[]>) {
  const vms = toComputed(rawVms)

  const { t } = useI18n()

  const exportableVms = computed(() => vms.value.filter(vm => areSomeVmOperationAllowed(vm, VM_OPERATION.EXPORT)))

  const compression = ref(VM_COMPRESSION_TYPE.DISABLED)

  const { run, canRun: canExportVms, isRunning } = useVmExportJob(exportableVms, compression)

  const isExportingVms = computed(
    () => isRunning.value || vms.value.some(vm => isVmOperationPending(vm, VM_OPERATION.EXPORT))
  )

  const { open: openExportModal } = useOverlay({
    component: () => import('@/components/modals/VmExportModal.vue'),
    events: {
      onConfirm: compressionType => {
        compression.value = compressionType

        return run()
      },
      onCancel: true,
    },
  })

  const exportActions = computed((): LeafActionItem[] => [
    {
      label: t('action:export-vm', 2),
      icon: 'action:download',
      onClick: () => openExportModal({ props: { count: exportableVms.value.length } }),
      disabled: !canExportVms.value,
      busy: isExportingVms.value,
      hint: vms.value.length > 0 && exportableVms.value.length === 0 ? t('no-selected-vm-can-be-exported') : undefined,
    },
    {
      label: t('action:export-table-to', { type: '.json' }),
      icon: 'fa:code',
      onClick: () => exportVmsAsJsonFile(vms.value, `vms_${new Date().toISOString()}.json`),
    },
    {
      label: t('action:export-table-to', { type: '.csv' }),
      icon: 'fa:file-csv',
      onClick: () => exportVmsAsCsvFile(vms.value, `vms_${new Date().toISOString()}.csv`),
    },
  ])

  return {
    exportActions,
  }
}
