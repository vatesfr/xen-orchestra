import type { RollingUpdateActionRunner } from '@/modules/pool/composables/use-pool-rolling-update-state.composable.ts'
import { useXoPoolRollingUpdateJob } from '@/modules/pool/jobs/xo-pool-rolling-update.job.ts'
import type { FrontXoPool } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import { useXoPoolMissingPatchesCollection } from '@/modules/pool/remote-resources/use-xo-pool-missing-patches-collection.ts'
import { useXoPoolRollingUpdatePrecheck } from '@/modules/pool/remote-resources/use-xo-pool-rolling-update-precheck.ts'
import {
  getRollingUpdateBlockingChecks,
  type RollingUpdateStartOptions,
} from '@/modules/pool/utils/rolling-update.util.ts'
import { useOverlay } from '@core/packages/overlay/use-overlay.ts'
import { toComputed } from '@core/utils/to-computed.util.ts'
import { computed, type MaybeRefOrGetter, ref } from 'vue'

export function usePoolRollingUpdateStart(
  rawPool: MaybeRefOrGetter<FrontXoPool>,
  rawIsEnabled: MaybeRefOrGetter<boolean>,
  runAndReload: RollingUpdateActionRunner
) {
  const pool = toComputed(rawPool)

  const isEnabled = toComputed(rawIsEnabled)

  const { checks, isPrecheckReady, hasPrecheckError } = useXoPoolRollingUpdatePrecheck(
    { isEnabled },
    () => pool.value.id
  )

  const { poolMissingPatches, arePoolMissingPatchesReady, hasPoolMissingPatchesError } =
    useXoPoolMissingPatchesCollection({}, () => pool.value.id)

  const options = ref<RollingUpdateStartOptions>()

  const {
    run,
    canRun: canStartRollingUpdate,
    isRunning: isStartingRollingUpdate,
    errorMessage: startRollingUpdateErrorMessage,
  } = useXoPoolRollingUpdateJob(
    pool,
    options,
    () => (isPrecheckReady.value && !hasPrecheckError.value ? checks.value : undefined),
    () => (arePoolMissingPatchesReady.value && !hasPoolMissingPatchesError.value ? poolMissingPatches.value : undefined)
  )

  const { open } = useOverlay({
    component: () => import('@/modules/pool/components/updates/PoolRollingUpdateStartModal.vue'),
    events: {
      onConfirm: (newOptions: RollingUpdateStartOptions) => {
        options.value = newOptions

        void runAndReload(run)
      },
      onCancel: true,
    },
  })

  const blockingChecks = computed(() => getRollingUpdateBlockingChecks(checks.value))

  const { open: openCannotStartModal } = useOverlay({
    component: () => import('@/modules/pool/components/updates/PoolRollingUpdateCannotStartModal.vue'),
    events: {
      onClose: true,
    },
  })

  function startRollingUpdate() {
    if (blockingChecks.value.length > 0) {
      return openCannotStartModal({ props: { pool: pool.value, blockingChecks: blockingChecks.value } })
    }

    return open({ props: { checks: checks.value } })
  }

  return { startRollingUpdate, canStartRollingUpdate, isStartingRollingUpdate, startRollingUpdateErrorMessage }
}
