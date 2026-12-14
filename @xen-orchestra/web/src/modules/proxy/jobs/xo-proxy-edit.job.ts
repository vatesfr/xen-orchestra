import { xoProxyArg } from '@/modules/proxy/jobs/xo-proxy-args.ts'
import { xoProxyEditPayloadArg } from '@/modules/proxy/jobs/xo-proxy-edit-args.ts'
import { fetchPatch } from '@/shared/utils/fetch.util.ts'
import { defineJob, JobError, JobRunningError } from '@core/packages/job'
import { useI18n } from 'vue-i18n'

export const useXoProxyEditJob = defineJob('proxy.edit', [xoProxyArg, xoProxyEditPayloadArg], () => {
  const { t } = useI18n()

  return {
    async run(proxy, payload) {
      if (payload === undefined || Object.keys(payload).length === 0) {
        return
      }

      await fetchPatch(`proxies/${proxy.id}`, payload)
    },
    validate(isRunning, proxy) {
      if (proxy === undefined) {
        throw new JobError(t('job:proxy:missing-proxy'))
      }

      if (isRunning) {
        throw new JobRunningError(t('job:proxy-edit:in-progress'))
      }
    },
  }
})
