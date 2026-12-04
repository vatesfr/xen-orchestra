import type { XenApiVdi } from '@/libs/xen-api/xen-api.types.ts'
import { useVdiDeleteJob } from '@/modules/vdi/jobs/vdi-delete.job.ts'
import { useDeleteModal } from '@core/composables/modals/use-delete-modal.ts'
import { toComputed } from '@core/utils/to-computed.util.ts'
import type { MaybeRefOrGetter } from 'vue'
import { useI18n } from 'vue-i18n'

export function useVdiDelete(rawVdis: MaybeRefOrGetter<XenApiVdi[]>) {
  const vdis = toComputed(rawVdis)

  const { t } = useI18n()

  const {
    run,
    canRun: canDeleteVdis,
    isRunning: isDeletingVdis,
    errorMessage: deleteVdisErrorMessage,
  } = useVdiDeleteJob(vdis)

  const { open } = useDeleteModal()

  function deleteVdis() {
    const count = vdis.value.length

    return open({
      props: {
        subject: t('n-vdis', { n: count }),
        description: t('vdi-delete-warning'),
        confirmLabel: t('action:delete-n-vdis', { n: count }),
      },
      events: { onConfirm: () => run({ detached: true }) },
    })
  }

  return { deleteVdis, canDeleteVdis, isDeletingVdis, deleteVdisErrorMessage }
}
