import type { MissingPatch } from '@/modules/host/remote-resources/use-xo-host-missing-patches-collection.ts'
import { xoPoolArg } from '@/modules/pool/jobs/xo-pool-args.ts'
import { type FrontXoPool, poolFields } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import type { RollingUpdateStartOptions } from '@/modules/pool/utils/rolling-update.util.ts'
import { useJobPrivilegeRequirement } from '@/shared/composables/job-privilege-requirement.composable.ts'
import { fetchPost } from '@/shared/utils/fetch.util.ts'
import { defineJob, defineJobArg, JobError, JobRunningError } from '@core/packages/job'
import type { PoolRollingUpdatePrecheck } from '@vates/types'
import { useI18n } from 'vue-i18n'

const startOptionsArg = defineJobArg<RollingUpdateStartOptions | undefined>({ identify: false, toArray: false })

const checksArg = defineJobArg<PoolRollingUpdatePrecheck[] | undefined>({ identify: false, toArray: false })

const missingPatchesArg = defineJobArg<MissingPatch[] | undefined>({ identify: false, toArray: false })

export const useXoPoolRollingUpdateJob = defineJob(
  'pool.rolling-update',
  [xoPoolArg, startOptionsArg, checksArg, missingPatchesArg],
  () => {
    const { t } = useI18n()
    const { requirePrivilege } = useJobPrivilegeRequirement()

    return {
      // The task is not awaited: a rolling update lasts, and it is followed from the recovery record of the pool
      async run(pool: FrontXoPool, options: RollingUpdateStartOptions | undefined) {
        await fetchPost(`pools/${pool.id}/actions/rolling_update`, options)
      },

      validate: (
        isRunning,
        pool: FrontXoPool | undefined,
        options: RollingUpdateStartOptions | undefined,
        checks: PoolRollingUpdatePrecheck[] | undefined,
        missingPatches: MissingPatch[] | undefined
      ) => {
        if (pool === undefined) {
          throw new JobError(t('job:pool-rolling-update:missing-pool'))
        }

        if (isRunning) {
          throw new JobRunningError(t('job:pool-rolling-update:in-progress'))
        }

        if (missingPatches === undefined) {
          throw new JobError(t('job:pool-rolling-update:missing-patches-unavailable'))
        }

        if (missingPatches.length === 0) {
          throw new JobError(t('job:pool-rolling-update:no-missing-patches'))
        }

        if (checks === undefined) {
          throw new JobError(t('job:pool-rolling-update:missing-precheck'))
        }

        requirePrivilege({ resource: 'pool', action: 'rolling-update', objects: pool, knownFields: poolFields })
      },
    }
  }
)
