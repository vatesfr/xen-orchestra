import { useVmDeleteJob } from '@/jobs/vm-delete.job.ts'
import type { XenApiVm } from '@/libs/xen-api/xen-api.types.ts'
import { isVmDeletionBlocked } from '@/modules/vm/utils/vm.util.ts'
import { usePoolStore } from '@/stores/xen-api/pool.store.ts'
import { useVmStore } from '@/stores/xen-api/vm.store.ts'
import { useDeleteModal } from '@core/composables/modals/use-delete-modal.ts'
import { useTypeToConfirmModal } from '@core/composables/modals/use-type-to-confirm-modal.ts'
import { useRedirectAfterDelete } from '@core/composables/redirect-after-delete.composable.ts'
import { useUnselectAfterDelete } from '@core/composables/unselect-after-delete.composable.ts'
import { useOverlay } from '@core/packages/overlay/use-overlay.ts'
import { toComputed } from '@core/utils/to-computed.util.ts'
import { computed, type MaybeRefOrGetter, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { type RouteLocationRaw, useRoute } from 'vue-router'

export function useVmDelete(rawVms: MaybeRefOrGetter<XenApiVm[]>) {
  const vms = toComputed(rawVms)

  const { t } = useI18n()

  const { unselectIfDeleted } = useUnselectAfterDelete()

  const protectedVms = computed(() => vms.value.filter(vm => isVmDeletionBlocked(vm)))

  const deletableVms = computed(() => vms.value.filter(vm => !isVmDeletionBlocked(vm)))

  const { isRunning: isDeletingVms, errorMessage } = useVmDeleteJob(deletableVms)

  const confirmedVms = shallowRef<XenApiVm[]>([])

  const { run } = useVmDeleteJob(confirmedVms)

  const route = useRoute<'/vm/[uuid]'>()

  const { getVmHost } = useVmStore().subscribe()

  const { pool } = usePoolStore().subscribe()

  let redirection: { vmUuid: XenApiVm['uuid']; to: RouteLocationRaw } | undefined

  const { redirectIfOnObjectPage } = useRedirectAfterDelete({
    isOnObjectPage: () => redirection !== undefined && route.params.uuid === redirection.vmUuid,
    redirectTo: () => redirection?.to,
  })

  function getVmsPage(vm: XenApiVm): RouteLocationRaw {
    const host = getVmHost(vm)

    if (host !== undefined) {
      return { name: '/host/[uuid]/vms', params: { uuid: host.uuid } }
    }

    if (pool.value === undefined) {
      return { name: '/' }
    }

    return { name: '/pool/[uuid]/vms', params: { uuid: pool.value.uuid } }
  }

  const deleteVmsErrorMessage = computed(() =>
    vms.value.length > 0 && deletableVms.value.length === 0 ? t('job:vm-delete:blocked-operation') : errorMessage.value
  )

  const canDeleteVms = computed(() => deleteVmsErrorMessage.value === undefined)

  function deleteSelectedVms() {
    const vmUuids = confirmedVms.value.map(vm => vm.uuid)

    const vmOfCurrentPage = confirmedVms.value.find(vm => vm.uuid === route.params.uuid)

    redirection =
      vmOfCurrentPage === undefined ? undefined : { vmUuid: vmOfCurrentPage.uuid, to: getVmsPage(vmOfCurrentPage) }

    run({
      detached: true,
      onSuccess: async results => {
        unselectIfDeleted(vmUuids, results)

        await redirectIfOnObjectPage(results)
      },
    })
  }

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
    confirmedVms.value = deletableVms.value

    const count = confirmedVms.value.length

    if (protectedVms.value.length > 0) {
      return openPartialDeletionDrawer({
        props: {
          title: t('partial-deletion'),
          summary: [
            t('n-vms-protected-against-deletion', { n: protectedVms.value.length }),
            t('only-n-of-total-vms-will-be-deleted', { n: count, total: vms.value.length }),
          ],
          info: t('protected-vms-delete-info', { n: protectedVms.value.length }),
          actionableVms: confirmedVms.value,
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
          subject: confirmedVms.value[0].name_label,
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
