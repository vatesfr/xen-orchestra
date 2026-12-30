import { fetchPost } from '@/shared/utils/fetch.util.ts'
import { defineJob, JobRunningError } from '@core/packages/job'
import { useI18n } from 'vue-i18n'

/**
 * Reboot the server running XO: the package-manager plugin answers first, then reboots
 */
export const useXoServerRebootJob = defineJob('server.reboot', [], () => {
  const { t } = useI18n()

  return {
    async run() {
      await fetchPost('plugins/package-manager/actions/reboot')
    },
    validate(isRunning) {
      if (isRunning) {
        throw new JobRunningError(t('job:server-reboot:in-progress'))
      }
    },
  }
})
