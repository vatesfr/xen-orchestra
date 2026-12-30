import { useXoPackageUpdates } from '@/modules/xoa/remote-resources/use-xo-package-updates.ts'
import { fetchPost } from '@/shared/utils/fetch.util.ts'
import { defineJob, JobRunningError } from '@core/packages/job'
import { useI18n } from 'vue-i18n'

/**
 * Refresh the package indexes of the server, then reload the upgradable packages
 */
export const useXoPackageRefreshJob = defineJob('package.refresh', [], () => {
  const { t } = useI18n()
  // only reloads the packages: the page decides when they are fetched
  const { $context } = useXoPackageUpdates({ isEnabled: false })

  return {
    async run() {
      await fetchPost('plugins/package-manager/updates/actions/refresh')
      await $context.forceReload()
    },
    validate(isRunning) {
      if (isRunning) {
        throw new JobRunningError(t('job:package-refresh:in-progress'))
      }
    },
  }
})
