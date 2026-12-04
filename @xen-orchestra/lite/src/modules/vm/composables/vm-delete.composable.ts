import { useVmDeleteJob } from '@/jobs/vm-delete.job.ts'
import type { XenApiVm } from '@/libs/xen-api/xen-api.types.ts'
import { isVmDeletionBlocked } from '@/modules/vm/utils/vm.util.ts'
import { useBlockedModal } from '@core/composables/modals/use-blocked-modal.ts'
import { useDeleteModal } from '@core/composables/modals/use-delete-modal.ts'
import { useTypeToConfirmModal } from '@core/composables/modals/use-type-to-confirm-modal.ts'
import { useUnselectAfterDelete } from '@core/composables/unselect-after-delete.composable.ts'
import { useOverlay } from '@core/packages/overlay/use-overlay.ts'
import { toComputed } from '@core/utils/to-computed.util.ts'
import { computed, type MaybeRefOrGetter } from 'vue'
import { useI18n } from 'vue-i18n'

export function useVmDelete(rawVms: MaybeRefOrGetter<XenApiVm[]>) {
  const vms = toComputed(rawVms)

  const { t } = useI18n()

  const { unselectIfDeleted } = useUnselectAfterDelete()

  const protectedVms = computed(() => vms.value.filter(vm => isVmDeletionBlocked(vm)))

  const deletableVms = computed(() => vms.value.filter(vm => !isVmDeletionBlocked(vm)))

  const { run, isRunning: isDeletingVms, errorMessage } = useVmDeleteJob(deletableVms)

  const isDeletionBlocked = computed(() => vms.value.length > 0 && deletableVms.value.length === 0)

  const deleteVmsErrorMessage = computed(() => (isDeletionBlocked.value ? undefined : errorMessage.value))

  const canDeleteVms = computed(() => deleteVmsErrorMessage.value === undefined)

  function deleteSelectedVms() {
    const vmUuids = deletableVms.value.map(vm => vm.uuid)

    run({
      detached: true,
      onSuccess: results => unselectIfDeleted(vmUuids, results),
    })
  }

  const { open: openBlockedModal } = useBlockedModal()

  const { open: openDeleteModal } = useDeleteModal()

  const { open: openTypeToConfirmModal } = useTypeToConfirmModal()

  const { open: openPartialDeletionDrawer } = useOverlay({
    component: () => import('@/modules/vm/components/drawer/VmPartialActionDrawer.vue'),
    events: {
      onConfirm: deleteSelectedVms,
      onCancel: true,
    },
  })

  function deleteVms() {
    if (isDeletionBlocked.value) {
      return openBlockedModal({ props: { blockedOperation: 'destroy' } })
    }

    const count = deletableVms.value.length

    if (protectedVms.value.length > 0) {
      return openPartialDeletionDrawer({
        props: {
          title: t('partial-deletion'),
          summary: [
            t('n-vms-protected-against-deletion', { n: protectedVms.value.length }),
            t('only-n-of-total-vms-will-be-deleted', { n: count, total: vms.value.length }),
          ],
          info: t('protected-vms-delete-info', { n: protectedVms.value.length }),
          actionableVms: deletableVms.value,
          blockedVms: protectedVms.value,
          actionableLabel: t('deletable-vms'),
          blockedLabel: t('protected-vms'),
          confirmLabel: t('action:delete-n-vms', { n: count }),
        },
      })
    }

    if (count === 1) {
      return openDeleteModal({
        props: {
          accent: 'danger',
          subject: deletableVms.value[0].name_label,
          description: t('vm-delete-warning'),
          confirmLabel: t('action:delete-n-vms', { n: 1 }),
        },
        events: {
          onConfirm: deleteSelectedVms,
        },
      })
    }

    return openTypeToConfirmModal({
      props: {
        accent: 'danger',
        icon: 'status:danger-picto',
        title: t('modal:vm-delete-title', { n: count }),
        description: t('modal:vms-delete-message', { n: count }),
        confirmationText: t('n-vms', { n: count }),
        confirmLabel: t('action:delete-n-vms', { n: count }),
      },
      events: {
        onConfirm: deleteSelectedVms,
      },
    })
  }

  return {
    deleteVms,
    canDeleteVms,
    isDeletingVms,
    deleteVmsErrorMessage,
  }
}
