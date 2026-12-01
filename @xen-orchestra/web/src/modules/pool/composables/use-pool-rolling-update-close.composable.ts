import type { RollingUpdateActionRunner } from '@/modules/pool/composables/use-pool-rolling-update-state.composable.ts'
import { useXoPoolFinalizeRollingUpdateJob } from '@/modules/pool/jobs/xo-pool-finalize-rolling-update.job.ts'
import type { FrontXoPool } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import type { PoolRollingUpdateRecovery } from '@vates/types'
import type { MaybeRefOrGetter } from 'vue'

export function usePoolRollingUpdateClose(
  rawPool: MaybeRefOrGetter<FrontXoPool>,
  rawRecovery: MaybeRefOrGetter<PoolRollingUpdateRecovery | undefined>,
  runAndReload: RollingUpdateActionRunner
) {
  const {
    run,
    canRun: canCloseRollingUpdate,
    isRunning: isClosingRollingUpdate,
    errorMessage: closeRollingUpdateErrorMessage,
  } = useXoPoolFinalizeRollingUpdateJob(rawPool, false, rawRecovery)

  function closeRollingUpdate() {
    return runAndReload(run)
  }

  return { closeRollingUpdate, canCloseRollingUpdate, isClosingRollingUpdate, closeRollingUpdateErrorMessage }
}
