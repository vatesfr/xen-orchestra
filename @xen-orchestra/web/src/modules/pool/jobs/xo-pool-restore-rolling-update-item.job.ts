import { xoPoolArg } from '@/modules/pool/jobs/xo-pool-args.ts'
import { type FrontXoPool, poolFields } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import { useJobPrivilegeRequirement } from '@/shared/composables/job-privilege-requirement.composable.ts'
import { useXoTaskUtils } from '@/shared/composables/xo-task-utils.composable.ts'
import { fetchPost } from '@/shared/utils/fetch.util.ts'
import { defineJob, defineJobArg, JobError, JobRunningError } from '@core/packages/job'
import type { PoolRollingUpdateRecoveryUnrestoredItem, XoTask } from '@vates/types'
import { useI18n } from 'vue-i18n'

const unrestoredItemArg = defineJobArg<PoolRollingUpdateRecoveryUnrestoredItem>({
  identify: false,
  toArray: false,
})

export const useXoPoolRestoreRollingUpdateItemJob = defineJob(
  'pool.restore-rolling-update-item',
  [xoPoolArg, unrestoredItemArg],
  () => {
    const { t } = useI18n()
    const { monitorTask } = useXoTaskUtils()
    const { requirePrivilege } = useJobPrivilegeRequirement()

    return {
      async run(pool: FrontXoPool, item: PoolRollingUpdateRecoveryUnrestoredItem) {
        const { taskId } = await fetchPost<{ taskId: XoTask['id'] }>(
          `pools/${pool.id}/actions/restore_rolling_update_item`,
          { type: item.type, id: item.id }
        )

        await monitorTask(taskId)
      },

      validate: (
        isRunning,
        pool: FrontXoPool | undefined,
        item: PoolRollingUpdateRecoveryUnrestoredItem | undefined
      ) => {
        if (pool === undefined) {
          throw new JobError(t('job:pool-restore-rolling-update-item:missing-pool'))
        }

        if (isRunning) {
          throw new JobRunningError(t('job:pool-restore-rolling-update-item:in-progress'))
        }

        if (item === undefined) {
          throw new JobError(t('job:pool-restore-rolling-update-item:missing-item'))
        }

        if (!item.restorable) {
          throw new JobError(t('job:pool-restore-rolling-update-item:not-restorable'))
        }

        requirePrivilege({ resource: 'pool', action: 'rolling-update', objects: pool, knownFields: poolFields })
      },
    }
  }
)
