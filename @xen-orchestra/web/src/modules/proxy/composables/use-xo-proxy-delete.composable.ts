import { useXoProxyDeleteJob } from '@/modules/proxy/jobs/xo-proxy-delete.job.ts'
import type { FrontXoProxy } from '@/modules/proxy/remote-resources/use-xo-proxy-collection.ts'
import type { LeafActionItem } from '@core/components/menu/VtsActionsMenu.vue'
import { useDeleteModal } from '@core/composables/modals/use-delete-modal.ts'
import { useTypeToConfirmModal } from '@core/composables/modals/use-type-to-confirm-modal.ts'
import { useUnselectAfterDelete } from '@core/composables/unselect-after-delete.composable.ts'
import { toComputed } from '@core/utils/to-computed.util.ts'
import { computed, type MaybeRefOrGetter } from 'vue'
import { useI18n } from 'vue-i18n'

export function useXoProxyDelete(rawProxies: MaybeRefOrGetter<FrontXoProxy[]>) {
  const proxies = toComputed(rawProxies)

  const { t } = useI18n()

  const { unselectIfDeleted } = useUnselectAfterDelete()

  const {
    run,
    canRun: canDelete,
    isRunning: isDeleting,
    errorMessage: deleteErrorMessage,
  } = useXoProxyDeleteJob(proxies)

  function deleteProxies() {
    const proxyIds = proxies.value.map(proxy => proxy.id)

    run({
      detached: true,
      onSuccess: results => unselectIfDeleted(proxyIds, results),
    })
  }

  const { open: openDeleteModal } = useDeleteModal()

  const { open: openTypeToConfirmModal } = useTypeToConfirmModal()

  function openModal() {
    const count = proxies.value.length

    if (count === 1) {
      const [proxy] = proxies.value

      return openDeleteModal({
        props: {
          accent: 'danger',
          subject: proxy.name,
          description:
            proxy.vmUuid === undefined ? t('modal:proxy-delete-message-no-vm') : t('modal:proxy-delete-message'),
          confirmLabel: t('action:delete-n-proxies', { n: 1 }),
        },
        events: {
          onConfirm: deleteProxies,
        },
      })
    }

    return openTypeToConfirmModal({
      props: {
        accent: 'danger',
        icon: 'status:danger-picto',
        title: t('modal:proxies-delete-title', { n: count }),
        description: t('modal:proxies-delete-message'),
        confirmationText: t('n-proxies', { n: count }),
        confirmLabel: t('action:delete-n-proxies', { n: count }),
      },
      events: {
        onConfirm: deleteProxies,
      },
    })
  }

  const deleteAction = computed(
    (): LeafActionItem => ({
      label: t('action:delete'),
      icon: 'action:delete',
      accent: 'danger',
      separator: true,
      onClick: () => openModal(),
      disabled: !canDelete.value,
      busy: isDeleting.value,
      hint: deleteErrorMessage.value,
    })
  )

  return {
    deleteAction,
  }
}
