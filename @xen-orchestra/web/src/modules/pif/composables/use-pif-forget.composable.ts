import { useXoPifForgetJob } from '@/modules/pif/jobs/xo-pif-forget.job.ts'
import type { FrontXoPif } from '@/modules/pif/remote-resources/use-xo-pif-collection.ts'
import { useForgetModal } from '@core/composables/modals/use-forget-modal.ts'
import { useUnselectAfterDelete } from '@core/composables/unselect-after-delete.composable.ts'
import { toComputed } from '@core/utils/to-computed.util.ts'
import type { MaybeRefOrGetter } from 'vue'
import { useI18n } from 'vue-i18n'

export function usePifForget(rawPifs: MaybeRefOrGetter<FrontXoPif[]>) {
  const pifs = toComputed(rawPifs)

  const { t } = useI18n()

  const { unselectIfDeleted } = useUnselectAfterDelete()

  const {
    run,
    canRun: canForgetPifs,
    isRunning: isForgettingPifs,
    errorMessage: forgetPifsErrorMessage,
    isRestricted: isForgetPifsRestricted,
  } = useXoPifForgetJob(pifs)

  const { open } = useForgetModal()

  function forgetPifs() {
    const count = pifs.value.length
    const pifIds = pifs.value.map(pif => pif.id)

    return open({
      props: {
        subject: t('n-pifs', { n: count }),
        description: t('modal:pif-forget-message', { n: count }),
        confirmLabel: t('action:forget-n-pifs', { n: count }),
      },
      events: {
        onConfirm: () =>
          run({
            detached: true,
            onSuccess: results => unselectIfDeleted(pifIds, results),
          }),
      },
    })
  }

  return { forgetPifs, canForgetPifs, isForgettingPifs, forgetPifsErrorMessage, isForgetPifsRestricted }
}
