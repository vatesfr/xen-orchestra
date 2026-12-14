import { xoProxiesArg } from '@/modules/proxy/jobs/xo-proxy-args.ts'
import { xoProxyUpgradeOptionsArg } from '@/modules/proxy/jobs/xo-proxy-upgrade-args.ts'
import type { FrontXoProxy } from '@/modules/proxy/remote-resources/use-xo-proxy-collection.ts'
import { ApiError } from '@/shared/error/api.error.ts'
import { fetchPost } from '@/shared/utils/fetch.util.ts'
import { defineJob, JobError, JobRunningError } from '@core/packages/job'
import { HttpCodes } from '@core/types/http-codes.type.ts'
import { useI18n } from 'vue-i18n'

export const useXoProxyUpgradeJob = defineJob('proxy.upgrade', [xoProxiesArg, xoProxyUpgradeOptionsArg], () => {
  const { t } = useI18n()

  return {
    async run(proxies: FrontXoProxy[], options) {
      const results = await Promise.allSettled(
        proxies.map(async proxy => {
          try {
            await fetchPost(`proxies/${proxy.id}/actions/upgrade?sync=true`, options)

            return { hasRunningBackupJobs: false }
          } catch (error) {
            const hasRunningBackupJobs =
              error instanceof ApiError &&
              error.status === HttpCodes.Conflict &&
              (error.cause?.data as { object?: string } | undefined)?.object === 'runningJobs'

            if (hasRunningBackupJobs) {
              return { hasRunningBackupJobs: true }
            }

            throw error
          }
        })
      )

      results.forEach((result, index) => {
        if (result.status === 'rejected') {
          console.error(`Failed to upgrade proxy ${proxies[index].id}:`, result.reason)
        }
      })

      return results
    },
    validate(isRunning, proxies: FrontXoProxy[], options) {
      if (proxies.length === 0) {
        throw new JobError(t('job:proxy:missing-proxy'))
      }

      if (isRunning) {
        throw new JobRunningError(t('job:proxy-upgrade:in-progress'))
      }

      if (options?.force) {
        const proxiesWithoutVm = proxies.filter(proxy => proxy.vmUuid === undefined)

        if (proxiesWithoutVm.length > 0) {
          throw new JobError(
            proxies.length === 1
              ? t('job:proxy-upgrade:force-needs-vm')
              : t('job:proxy-upgrade:n-proxies-without-vm', { n: proxiesWithoutVm.length })
          )
        }
      }
    },
  }
})
