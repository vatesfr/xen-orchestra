import { xoPoolArg } from '@/modules/pool/jobs/xo-pool-args.ts'
import { type FrontXoPool, poolFields } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import { canCloseRollingUpdate, isRollingUpdateLive } from '@/modules/pool/utils/rolling-update.util.ts'
import { useJobPrivilegeRequirement } from '@/shared/composables/job-privilege-requirement.composable.ts'
import { useXoTaskUtils } from '@/shared/composables/xo-task-utils.composable.ts'
import { fetchPost } from '@/shared/utils/fetch.util.ts'
import { defineJob, defineJobArg, JobError, JobRunningError } from '@core/packages/job'
import type { PoolRollingUpdateRecovery, XoTask } from '@vates/types'
import { useI18n } from 'vue-i18n'

const forceArg = defineJobArg<boolean>({ identify: false, toArray: false })

const recoveryArg = defineJobArg<PoolRollingUpdateRecovery | undefined>({ identify: false, toArray: false })

export const useXoPoolFinalizeRollingUpdateJob = defineJob(
  'pool.finalize-rolling-update',
  [xoPoolArg, forceArg, recoveryArg],
  () => {
    const { t } = useI18n()
    const { monitorTask } = useXoTaskUtils()
    const { requirePrivilege } = useJobPrivilegeRequirement()

    return {
      async run(pool: FrontXoPool, force: boolean) {
        const { taskId } = await fetchPost<{ taskId: XoTask['id'] }>(
          `pools/${pool.id}/actions/finalize_rolling_update`,
          { force }
        )

        await monitorTask(taskId)
      },

      validate: (
        isRunning,
        pool: FrontXoPool | undefined,
        force: boolean | undefined,
        recovery: PoolRollingUpdateRecovery | undefined
      ) => {
        if (pool === undefined) {
          throw new JobError(t('job:pool-finalize-rolling-update:missing-pool'))
        }

        if (isRunning) {
          throw new JobRunningError(t('job:pool-finalize-rolling-update:in-progress'))
        }

        if (recovery === undefined) {
          throw new JobError(t('job:pool-finalize-rolling-update:missing-recovery'))
        }

        if (isRollingUpdateLive(recovery)) {
          throw new JobError(t('job:pool-finalize-rolling-update:run-in-progress'))
        }

        if (!force) {
          if (recovery.status === 'blocked') {
            throw new JobError(t('job:pool-finalize-rolling-update:blocked'))
          }

          if (!canCloseRollingUpdate(recovery)) {
            throw new JobError(t('job:pool-finalize-rolling-update:items-to-restore'))
          }
        }

        requirePrivilege({ resource: 'pool', action: 'rolling-update', objects: pool, knownFields: poolFields })
      },
    }
  }
)
