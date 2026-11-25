import { xoProxyArg, xoProxyUpgradeOptionsArg } from '@/modules/proxy/jobs/xo-proxy-args.ts'
import { ApiError } from '@/shared/error/api.error.ts'
import { fetchPost } from '@/shared/utils/fetch.util.ts'
import { defineJob, JobError, JobRunningError } from '@core/packages/job'
import { HttpCodes } from '@core/types/http-codes.type.ts'
import { useI18n } from 'vue-i18n'

export const useXoProxyUpgradeJob = defineJob('proxy.upgrade', [xoProxyArg, xoProxyUpgradeOptionsArg], () => {
  const { t } = useI18n()

  return {
    // `sync=true`: the refusal because of running backup jobs (409) is returned by the request, not by a task
    async run(proxy, options) {
      try {
        await fetchPost(`proxies/${proxy.id}/actions/upgrade?sync=true`, options)

        return { hasRunningBackupJobs: false }
      } catch (error) {
        if (error instanceof ApiError && error.status === HttpCodes.Conflict) {
          return { hasRunningBackupJobs: true }
        }

        throw error
      }
    },
    validate(isRunning, proxy, options) {
      if (proxy === undefined) {
        throw new JobError(t('job:proxy:missing-proxy'))
      }

      if (isRunning) {
        throw new JobRunningError(t('job:proxy-upgrade:in-progress'))
      }

      if (options?.force && proxy.vmUuid === undefined) {
        throw new JobError(t('job:proxy-upgrade:force-needs-vm'))
      }
    },
  }
})
