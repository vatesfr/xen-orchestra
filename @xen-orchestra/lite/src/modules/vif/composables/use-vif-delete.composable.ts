import type { XenApiVif } from '@/libs/xen-api/xen-api.types.ts'
import { useVifDeleteJob } from '@/modules/vif/jobs/vif-delete.job.ts'
import { useDeleteModal } from '@core/composables/modals/use-delete-modal.ts'
import { useRouteQuery } from '@core/composables/route-query.composable.ts'
import { toComputed } from '@core/utils/to-computed.util.ts'
import type { MaybeRefOrGetter } from 'vue'
import { useI18n } from 'vue-i18n'

export function useVifDelete(rawVifs: MaybeRefOrGetter<XenApiVif[]>) {
  const vifs = toComputed(rawVifs)

  const { t } = useI18n()

  const selectedVifId = useRouteQuery('id')

  const {
    run,
    canRun: canDeleteVifs,
    isRunning: isDeletingVifs,
    errorMessage: deleteVifsErrorMessage,
  } = useVifDeleteJob(vifs)

  const { open } = useDeleteModal()

  function deleteVifs() {
    const count = vifs.value.length

    return open({
      props: {
        subject: t('n-vifs', { n: count }),
        confirmLabel: t('action:delete-n-vifs', { n: count }),
      },
      events: {
        onConfirm: () => {
          const isSelectedVifDeleted = vifs.value.some(vif => vif.uuid === selectedVifId.value)

          run({
            detached: true,
            onSuccess: () => {
              if (isSelectedVifDeleted) {
                selectedVifId.value = ''
              }
            },
          })
        },
      },
    })
  }

  return { deleteVifs, canDeleteVifs, isDeletingVifs, deleteVifsErrorMessage }
}
