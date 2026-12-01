import type { RollingUpdateActionRunner } from '@/modules/pool/composables/use-pool-rolling-update-state.composable.ts'
import { useXoPoolFinalizeRollingUpdateJob } from '@/modules/pool/jobs/xo-pool-finalize-rolling-update.job.ts'
import type { FrontXoPool } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import { useTypeToConfirmModal } from '@core/composables/modals/use-type-to-confirm-modal.ts'
import { toComputed } from '@core/utils/to-computed.util.ts'
import type { PoolRollingUpdateRecovery } from '@vates/types'
import type { MaybeRefOrGetter } from 'vue'
import { useI18n } from 'vue-i18n'

export function usePoolRollingUpdateForceClose(
  rawPool: MaybeRefOrGetter<FrontXoPool>,
  rawRecovery: MaybeRefOrGetter<PoolRollingUpdateRecovery | undefined>,
  runAndReload: RollingUpdateActionRunner
) {
  const pool = toComputed(rawPool)

  const { t } = useI18n()

  const {
    run,
    canRun: canForceCloseRollingUpdate,
    isRunning: isForceClosingRollingUpdate,
    errorMessage: forceCloseRollingUpdateErrorMessage,
  } = useXoPoolFinalizeRollingUpdateJob(pool, true, rawRecovery)

  const { open: openTypeToConfirmModal } = useTypeToConfirmModal()

  // A forced close gives up what the run left unrestored: it is confirmed by typing the name of the pool
  function forceCloseRollingUpdate() {
    return openTypeToConfirmModal({
      props: {
        accent: 'danger',
        icon: 'status:danger-picto',
        title: t('rolling-update:force-close-title'),
        description: t('rolling-update:force-close-message'),
        confirmationText: pool.value.name_label,
        confirmLabel: t('action:force-close'),
      },
      events: {
        onConfirm: () => {
          void runAndReload(run)
        },
      },
    })
  }

  return {
    forceCloseRollingUpdate,
    canForceCloseRollingUpdate,
    isForceClosingRollingUpdate,
    forceCloseRollingUpdateErrorMessage,
  }
}
