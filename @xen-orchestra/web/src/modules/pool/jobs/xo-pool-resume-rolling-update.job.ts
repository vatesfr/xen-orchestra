import { xoPoolArg } from '@/modules/pool/jobs/xo-pool-args.ts'
import { type FrontXoPool, poolFields } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import { isRollingUpdateResumable, type RollingUpdateResumeOptions } from '@/modules/pool/utils/rolling-update.util.ts'
import { useJobPrivilegeRequirement } from '@/shared/composables/job-privilege-requirement.composable.ts'
import { fetchPost } from '@/shared/utils/fetch.util.ts'
import { defineJob, defineJobArg, JobError, JobRunningError } from '@core/packages/job'
import type { PoolRollingUpdateRecoveryRun } from '@vates/types'
import { useI18n } from 'vue-i18n'

const resumeOptionsArg = defineJobArg<RollingUpdateResumeOptions | undefined>({ identify: false, toArray: false })

const rollingUpdateRunArg = defineJobArg<PoolRollingUpdateRecoveryRun | undefined>({ identify: false, toArray: false })

export const useXoPoolResumeRollingUpdateJob = defineJob(
  'pool.resume-rolling-update',
  [xoPoolArg, resumeOptionsArg, rollingUpdateRunArg],
  () => {
    const { t } = useI18n()
    const { requirePrivilege } = useJobPrivilegeRequirement()

    return {
      // The task is not awaited: a rolling update lasts, and it is followed from the recovery record of the pool
      async run(pool: FrontXoPool, options: RollingUpdateResumeOptions | undefined) {
        await fetchPost(`pools/${pool.id}/actions/resume_rolling_update`, options)
      },

      validate: (
        isRunning,
        pool: FrontXoPool | undefined,
        options: RollingUpdateResumeOptions | undefined,
        rollingUpdateRun: PoolRollingUpdateRecoveryRun | undefined
      ) => {
        if (isRunning) {
          throw new JobRunningError(t('job:pool-resume-rolling-update:in-progress'))
        }

        if (pool === undefined) {
          throw new JobError(t('job:pool-resume-rolling-update:missing-pool'))
        }

        requirePrivilege({ resource: 'pool', action: 'rolling-update', objects: pool, knownFields: poolFields })

        if (rollingUpdateRun === undefined) {
          throw new JobError(t('job:pool-resume-rolling-update:missing-run'))
        }

        if (!isRollingUpdateResumable(rollingUpdateRun)) {
          throw new JobError(t('job:pool-resume-rolling-update:not-resumable'))
        }
      },
    }
  }
)
