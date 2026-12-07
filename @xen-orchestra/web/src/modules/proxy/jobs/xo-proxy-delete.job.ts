import { xoProxyArg } from '@/modules/proxy/jobs/xo-proxy-args.ts'
import { fetchDelete } from '@/shared/utils/fetch.util.ts'
import { defineJob, JobError, JobRunningError } from '@core/packages/job'
import { useI18n } from 'vue-i18n'

// destroys the VM of the proxy, if any, then removes the proxy from XO
export const useXoProxyDeleteJob = defineJob('proxy.delete', [xoProxyArg], () => {
  const { t } = useI18n()

  return {
    run(proxy) {
      return fetchDelete(`proxies/${proxy.id}`)
    },
    validate(isRunning, proxy) {
      if (proxy === undefined) {
        throw new JobError(t('job:proxy:missing-proxy'))
      }

      if (isRunning) {
        throw new JobRunningError(t('job:proxy-delete:in-progress'))
      }
    },
  }
})
