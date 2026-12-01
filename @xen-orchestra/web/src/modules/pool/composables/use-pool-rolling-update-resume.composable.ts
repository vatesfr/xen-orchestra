import type { RollingUpdateActionRunner } from '@/modules/pool/composables/use-pool-rolling-update-state.composable.ts'
import { useXoPoolResumeRollingUpdateJob } from '@/modules/pool/jobs/xo-pool-resume-rolling-update.job.ts'
import type { FrontXoPool } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import { useXoPoolRollingUpdatePrecheck } from '@/modules/pool/remote-resources/use-xo-pool-rolling-update-precheck.ts'
import { getOfferedStartOptions, type RollingUpdateResumeOptions } from '@/modules/pool/utils/rolling-update.util.ts'
import { useOverlay } from '@core/packages/overlay/use-overlay.ts'
import { toComputed } from '@core/utils/to-computed.util.ts'
import type { PoolRollingUpdateRecoveryRun } from '@vates/types'
import { reactiveComputed } from '@vueuse/core'
import { computed, type MaybeRefOrGetter, ref } from 'vue'

export function usePoolRollingUpdateResume(
  rawPool: MaybeRefOrGetter<FrontXoPool>,
  rawRollingUpdateRun: MaybeRefOrGetter<PoolRollingUpdateRecoveryRun | undefined>,
  runAndReload: RollingUpdateActionRunner
) {
  const pool = toComputed(rawPool)

  const rollingUpdateRun = toComputed(rawRollingUpdateRun)

  const options = ref<RollingUpdateResumeOptions>()

  const {
    run,
    canRun: canResumeRollingUpdate,
    isRunning: isResumingRollingUpdate,
    errorMessage: resumeRollingUpdateErrorMessage,
  } = useXoPoolResumeRollingUpdateJob(pool, options, rollingUpdateRun)

  const { checks } = useXoPoolRollingUpdatePrecheck({ isEnabled: canResumeRollingUpdate }, () => pool.value.id)

  // A resume refuses to run over backups like a start does, and takes the same option to go on anyway
  const canBypassBackupCheck = computed(() => getOfferedStartOptions(checks.value).includes('bypassBackupCheck'))

  const { open } = useOverlay({
    component: () => import('@/modules/pool/components/updates/PoolRollingUpdateResumeModal.vue'),
    events: {
      onConfirm: (newOptions: RollingUpdateResumeOptions) => {
        options.value = newOptions

        void runAndReload(run)
      },
      onCancel: true,
    },
  })

  const props = reactiveComputed(() => ({
    operatorChanges: rollingUpdateRun.value?.operatorChanges ?? [],
    canBypassBackupCheck: canBypassBackupCheck.value,
  }))

  function resumeRollingUpdate() {
    return open({ props })
  }

  return { resumeRollingUpdate, canResumeRollingUpdate, isResumingRollingUpdate, resumeRollingUpdateErrorMessage }
}
