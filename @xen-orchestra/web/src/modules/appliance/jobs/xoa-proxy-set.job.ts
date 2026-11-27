import { xoaProxyPayloadArg } from '@/modules/appliance/jobs/xoa-proxy-args.ts'
import type { XoaProxyPayload } from '@/modules/appliance/types/xoa-proxy.type.ts'
import { fetchPut } from '@/shared/utils/fetch.util.ts'
import { defineJob, JobError, JobRunningError } from '@core/packages/job'
import { useI18n } from 'vue-i18n'

function buildProxyUrl(payload: XoaProxyPayload): string {
  let credentials = ''

  if (payload.username !== undefined) {
    credentials = encodeURIComponent(payload.username)

    if (payload.password !== undefined) {
      credentials += `:${encodeURIComponent(payload.password)}`
    }

    credentials += '@'
  }

  let address = payload.host

  if (payload.port !== undefined) {
    address += `:${payload.port}`
  }

  return `${payload.protocol}//${credentials}${address}`
}

export const useXoaProxySetJob = defineJob('xoa.set-proxy', [xoaProxyPayloadArg], () => {
  const { t } = useI18n()

  return {
    async run(payload: XoaProxyPayload) {
      await fetchPut('plugins/xoa/proxy', { url: buildProxyUrl(payload) })
    },

    validate(isRunning, payload: XoaProxyPayload | undefined) {
      if (isRunning) {
        throw new JobRunningError(t('job:edit:in-progress'))
      }

      if (payload === undefined) {
        throw new JobError(t('job:arg:missing-payload'))
      }

      if (payload.host === '') {
        throw new JobError(t('job:arg:host-required'))
      }
    },
  }
})
