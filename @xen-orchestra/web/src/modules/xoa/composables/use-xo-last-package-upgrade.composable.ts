import { type FrontXoTask, useXoTaskCollection } from '@/modules/task/remote-resources/use-xo-task-collection.ts'
import { computed } from 'vue'

// the package-manager plugin names its task `upgrade packages`, the REST API prefixes it
export const PACKAGE_UPGRADE_TASK_NAME = 'REST API: upgrade packages'

/**
 * The most recent upgrade of packages of the server, from the XO tasks: an upgrade started from another session, or
 * before the page was reloaded, is seen as well
 */
export function useXoLastPackageUpgrade() {
  const { tasks } = useXoTaskCollection()

  const lastPackageUpgradeTask = computed<FrontXoTask | undefined>(() => {
    let lastTask: FrontXoTask | undefined
    for (const task of tasks.value) {
      if (
        task.properties.name === PACKAGE_UPGRADE_TASK_NAME &&
        (lastTask === undefined || task.start > lastTask.start)
      ) {
        lastTask = task
      }
    }
    return lastTask
  })

  const isUpgradingPackages = computed(() => lastPackageUpgradeTask.value?.status === 'pending')

  return { lastPackageUpgradeTask, isUpgradingPackages }
}
