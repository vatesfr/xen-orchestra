import { ApiError } from '@/shared/error/api.error.ts'
import { fetchPost } from '@/shared/utils/fetch.util.ts'
import { defineJob, defineJobArg, JobError, JobRunningError } from '@core/packages/job'
import { useI18n } from 'vue-i18n'

export type VdfLifecycleChange = { poolId: string; revision: number } & (
  | { action: 'disable'; expectedDocId: string }
  | { action: 'restore'; id: string }
)

type Result = { ok: true } | { ok: false; error: string; conflict?: boolean }

// Disabling and restoring are mutually exclusive on a given pool.
const changeArg = defineJobArg({ identify: (change: VdfLifecycleChange) => change.poolId, toArray: false })

export const useVdfLifecycleJob = defineJob('vdf.lifecycle', [changeArg], () => {
  const { t } = useI18n()

  return {
    async run(change) {
      const { action, poolId, revision } = change
      const body =
        action === 'disable' ? { expectedDocId: change.expectedDocId, revision } : { id: change.id, revision }

      let result: Result
      try {
        result = await fetchPost<Result>(`plugins/vdf/pools/${poolId}/actions/${action}`, body)
      } catch (error) {
        if (error instanceof ApiError && error.status === 403) {
          throw new JobError(t('firewall:lifecycle:admin'))
        }
        throw error
      }

      if (!result.ok) {
        throw new JobError(result.conflict ? t('firewall:lifecycle:conflict') : result.error)
      }
    },
    validate(isRunning, change) {
      if (isRunning) {
        throw new JobRunningError(t('firewall:lifecycle:busy'))
      }
      if (!change?.poolId || !(change.action === 'disable' ? change.expectedDocId : change.id)) {
        throw new JobError(t('job:arg:missing-payload'))
      }
    },
  }
})
