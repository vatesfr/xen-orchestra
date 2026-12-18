import { type FrontXoTask, useXoTaskCollection } from '@/modules/task/remote-resources/use-xo-task-collection.ts'
import { computed } from 'vue'
import type { RouteLocationRaw } from 'vue-router'

// the package-manager plugin names its task `upgrade packages`, the REST API prefixes it
export const PACKAGE_UPGRADE_TASK_NAME = 'REST API: upgrade packages'

export const PACKAGE_UPGRADE_HISTORY_ROUTE: RouteLocationRaw = {
  name: '/(site)/tasks',
  query: { 'qb.tasks': 'name:/upgrade packages/' },
}

/**
 * The most recent upgrade of packages of the appliance, from the XO tasks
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

  return { lastPackageUpgradeTask }
}
