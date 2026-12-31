import { fetchGet, fetchPost } from '@/shared/utils/fetch.util.ts'
import { defineJob, JobRunningError } from '@core/packages/job'
import { promiseTimeout } from '@vueuse/core'
import { useI18n } from 'vue-i18n'

const XO_SERVER_CHECK_INTERVAL_MS = 2_000

const XO_SERVER_RESTART_TIMEOUT_MS = 120_000

export const useXoaRestartXoServerJob = defineJob('xoa.restart-xo-server', [], () => {
  const { t } = useI18n()

  async function waitForXoServerRestart() {
    const deadline = Date.now() + XO_SERVER_RESTART_TIMEOUT_MS

    let hasStopped = false

    while (Date.now() < deadline) {
      await promiseTimeout(XO_SERVER_CHECK_INTERVAL_MS)

      try {
        await fetchGet('ping')
      } catch {
        hasStopped = true

        continue
      }

      if (hasStopped) {
        return
      }
    }

    if (hasStopped) {
      throw new Error('xo-server did not come back within the restart timeout')
    }

    throw new Error('xo-server did not stop within the restart timeout')
  }

  return {
    async run() {
      await fetchPost('plugins/xoa/actions/restart_xo_server')

      await waitForXoServerRestart()
    },

    validate(isRunning) {
      if (isRunning) {
        throw new JobRunningError(t('job:xoa-restart-xo-server:in-progress'))
      }
    },
  }
})
