import { useXoaPackages } from '@/modules/appliance/remote-resources/use-xoa-packages.ts'
import type { FrontXoTask } from '@/modules/task/remote-resources/use-xo-task-collection.ts'
import { useXoTaskUtils } from '@/shared/composables/xo-task-utils.composable.ts'
import { fetchPost } from '@/shared/utils/fetch.util.ts'
import { defineJob, JobRunningError } from '@core/packages/job'
import { promiseTimeout } from '@vueuse/core'
import { useI18n } from 'vue-i18n'

// TEMP: until the REST route runs it itself, the upgrade of XOA following the upgrade of xoa-updater is run here,
// the updater stops after upgrading itself, which makes its upgrade task fail
const UPDATER_CHECK_INTERVAL_MS = 2_000

const UPDATER_RESTART_TIMEOUT_MS = 60_000

export const useXoaUpgradeJob = defineJob('xoa.upgrade', [], () => {
  const { t } = useI18n()
  const { monitorTask } = useXoTaskUtils()
  const { checkUpdates, hasUpdates, isUpdaterOutdated } = useXoaPackages()

  async function startUpgrade() {
    const { taskId } = await fetchPost<{ taskId: FrontXoTask['id'] }>('plugins/xoa/updates/actions/upgrade')

    return taskId
  }

  async function upgrade() {
    const taskId = await startUpgrade()

    await monitorTask(taskId)
  }

  // the packages are only replaced by a successful check: `isUpdaterOutdated` stays true while xoa-updater restarts
  async function waitForUpdaterUpgrade() {
    const deadline = Date.now() + UPDATER_RESTART_TIMEOUT_MS

    while (Date.now() < deadline) {
      await promiseTimeout(UPDATER_CHECK_INTERVAL_MS)

      await checkUpdates()

      if (!isUpdaterOutdated.value) {
        return true
      }
    }

    return false
  }

  return {
    async run() {
      // read before the upgrade: once upgraded, xoa-updater is no longer outdated
      const willUpgradeUpdaterFirst = isUpdaterOutdated.value

      // a failed request starts no upgrade: xoa-updater will not restart
      const taskId = await startUpgrade()

      try {
        await monitorTask(taskId)
      } catch (error) {
        if (!willUpgradeUpdaterFirst) {
          throw error
        }

        const isUpdaterUpgraded = await waitForUpdaterUpgrade()

        // xoa-updater did not restart upgraded: the task failed for another reason
        if (!isUpdaterUpgraded) {
          throw error
        }

        if (hasUpdates.value) {
          await upgrade()
        }
      }
    },

    validate(isRunning) {
      if (isRunning) {
        throw new JobRunningError(t('job:xoa-upgrade:in-progress'))
      }
    },
  }
})
