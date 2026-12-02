import type { XenApiVdi, XenApiVm } from '@/libs/xen-api/xen-api.types.ts'
import { useVdiDeleteJob } from '@/modules/vdi/jobs/vdi-delete.job.ts'
import { useDeleteModal } from '@core/composables/modals/use-delete-modal.ts'
import { useRouteQuery } from '@core/composables/route-query.composable.ts'
import { toComputed } from '@core/utils/to-computed.util.ts'
import type { MaybeRefOrGetter } from 'vue'
import { useI18n } from 'vue-i18n'

export function useVdiDelete(rawVdis: MaybeRefOrGetter<XenApiVdi[]>, rawVm: MaybeRefOrGetter<XenApiVm>) {
  const vdis = toComputed(rawVdis)
  const vm = toComputed(rawVm)

  const { t } = useI18n()

  const selectedVdiId = useRouteQuery('id')

  const {
    run,
    canRun: canDeleteVdis,
    isRunning: isDeletingVdis,
    errorMessage: deleteVdisErrorMessage,
  } = useVdiDeleteJob(vdis, vm)

  const { open } = useDeleteModal()

  function deleteVdis() {
    const count = vdis.value.length

    return open({
      props: {
        subject: t('n-vdis', { n: count }),
        description: t('vdi-delete-warning'),
        confirmLabel: t('action:delete-n-vdis', { n: count }),
      },
      events: {
        onConfirm: () => {
          const isSelectedVdiDeleted = vdis.value.some(vdi => vdi.uuid === selectedVdiId.value)

          run({
            detached: true,
            onSuccess: () => {
              if (isSelectedVdiDeleted) {
                selectedVdiId.value = ''
              }
            },
          })
        },
      },
    })
  }

  return { deleteVdis, canDeleteVdis, isDeletingVdis, deleteVdisErrorMessage }
}
