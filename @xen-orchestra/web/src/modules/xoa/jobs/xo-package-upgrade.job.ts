import type { FrontXoTask } from '@/modules/task/remote-resources/use-xo-task-collection.ts'
import { useXoPackageUpdates } from '@/modules/xoa/remote-resources/use-xo-package-updates.ts'
import { useXoTaskUtils } from '@/shared/composables/xo-task-utils.composable.ts'
import { fetchPost } from '@/shared/utils/fetch.util.ts'
import { defineJob, defineJobArg, JobRunningError } from '@core/packages/job'
import { useI18n } from 'vue-i18n'

export type PackageUpgradeRequest = {
  /** the packages to upgrade, all upgradable packages when undefined */
  packages: string[] | undefined
  /** reboot the server after the upgrade when a package requires it */
  reboot: boolean
}

// apt runs one operation at a time: the request is not part of the identity
const packageUpgradeRequestArg = defineJobArg<PackageUpgradeRequest>({
  identify: false,
  toArray: false,
})

/**
 * Upgrade packages of the server in an XO task, see `PackageUpgradeRequest`
 *
 * With a reboot, the task ends right before it: the next reload of the packages fails until the server is back.
 */
export const useXoPackageUpgradeJob = defineJob('package.upgrade', [packageUpgradeRequestArg], () => {
  const { t } = useI18n()
  const { monitorTask } = useXoTaskUtils()
  // only reloads the packages: the page decides when they are fetched
  const { $context } = useXoPackageUpdates({ isEnabled: false })

  return {
    async run(request) {
      try {
        const { taskId } = await fetchPost<{ taskId: FrontXoTask['id'] }>(
          'plugins/package-manager/updates/actions/upgrade',
          request
        )
        await monitorTask(taskId)
      } finally {
        await $context.forceReload()
      }
    },
    validate(isRunning) {
      if (isRunning) {
        throw new JobRunningError(t('job:package-upgrade:in-progress'))
      }
    },
  }
})
