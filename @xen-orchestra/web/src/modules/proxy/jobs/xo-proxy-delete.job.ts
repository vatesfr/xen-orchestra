import { xoProxiesArg } from '@/modules/proxy/jobs/xo-proxy-args.ts'
import type { FrontXoProxy } from '@/modules/proxy/remote-resources/use-xo-proxy-collection.ts'
import { fetchDelete } from '@/shared/utils/fetch.util.ts'
import { defineJob, JobError, JobRunningError } from '@core/packages/job'
import { useI18n } from 'vue-i18n'

export const useXoProxyDeleteJob = defineJob('proxy.delete', [xoProxiesArg], () => {
  const { t } = useI18n()

  return {
    async run(proxies: FrontXoProxy[]) {
      const results = await Promise.allSettled(proxies.map(proxy => fetchDelete(`proxies/${proxy.id}`)))

      results.forEach((result, index) => {
        if (result.status === 'rejected') {
          console.error(`Failed to delete proxy ${proxies[index].id}:`, result.reason)
        }
      })

      return results
    },
    validate(isRunning, proxies: FrontXoProxy[]) {
      if (proxies.length === 0) {
        throw new JobError(t('job:proxy:missing-proxy'))
      }

      if (isRunning) {
        throw new JobRunningError(t('job:proxy-delete:in-progress'))
      }
    },
  }
})
