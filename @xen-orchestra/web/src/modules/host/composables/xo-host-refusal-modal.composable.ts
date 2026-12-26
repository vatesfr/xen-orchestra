import type { XoHostBypassParams } from '@/modules/host/jobs/xo-host-bypass-args.ts'
import type { FrontXoHost } from '@/modules/host/remote-resources/use-xo-host-collection.ts'
import type { BypassableRefusal } from '@/shared/utils/bypassable-refusal.util.ts'
import { useTypeToConfirmModal } from '@core/composables/modals/use-type-to-confirm-modal.ts'
import { useI18n } from 'vue-i18n'

export function useXoHostRefusalModal() {
  const { t } = useI18n()

  const { open } = useTypeToConfirmModal()

  /** Asks whether to go ahead with an action on `host` the API refused, nothing when it did not */
  function confirmRefusedAction(
    host: FrontXoHost,
    refusal: BypassableRefusal | undefined,
    confirmLabel: string,
    onConfirm: (bypassParams: XoHostBypassParams) => void
  ) {
    if (refusal === undefined) {
      return
    }

    // `bypassTwinstorCheck` is the only bypassable refusal yet
    return open({
      props: {
        accent: 'danger',
        icon: 'status:danger-picto',
        title: t('modal:twinstor-not-synced-title'),
        description: t('modal:twinstor-not-synced-message', { reason: refusal.reason }),
        confirmationText: host.name_label,
        confirmLabel,
      },
      events: {
        onConfirm: () => onConfirm({ [refusal.bypassParam]: true }),
      },
    })
  }

  return { confirmRefusedAction }
}
