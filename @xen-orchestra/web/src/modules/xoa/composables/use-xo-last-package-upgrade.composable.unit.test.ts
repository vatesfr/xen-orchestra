import type { FrontXoTask } from '@/modules/task/remote-resources/use-xo-task-collection.ts'
import {
  PACKAGE_UPGRADE_TASK_NAME,
  useXoLastPackageUpgrade,
} from '@/modules/xoa/composables/use-xo-last-package-upgrade.composable.ts'
import { createTask } from '@/test/create-task.ts'
import { mockXoTaskCollection, taskCollectionMock } from '@/test/mock-xo-task-collection.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { NOW } from '@/test/now.ts'

mockXoTaskCollection()

function createUpgradeTask(id: string, start: number, status: FrontXoTask['status'] = 'success') {
  return createTask({ id: id as FrontXoTask['id'], start, status, properties: { name: PACKAGE_UPGRADE_TASK_NAME } })
}

beforeEach(() => {
  taskCollectionMock.reset()
})

it('finds no upgrade among other tasks', () => {
  taskCollectionMock.tasks.value = [createTask({ properties: { name: 'REST API: upgrade proxy' } })]

  const { wrapper } = mountComposable(() => useXoLastPackageUpgrade())

  expect(wrapper.vm.lastPackageUpgradeTask).toBeUndefined()
})

it('returns the most recent upgrade, whatever the order of the tasks', () => {
  taskCollectionMock.tasks.value = [
    createUpgradeTask('old', NOW - 2000, 'failure'),
    createUpgradeTask('latest', NOW),
    createUpgradeTask('older', NOW - 5000),
  ]

  const { wrapper } = mountComposable(() => useXoLastPackageUpgrade())

  expect(wrapper.vm.lastPackageUpgradeTask?.id).toBe('latest')
  expect(wrapper.vm.isUpgradingPackages).toBe(false)
})

it('tells an upgrade is running while its task is pending', () => {
  taskCollectionMock.tasks.value = [createUpgradeTask('old', NOW - 2000), createUpgradeTask('running', NOW, 'pending')]

  const { wrapper } = mountComposable(() => useXoLastPackageUpgrade())

  expect(wrapper.vm.isUpgradingPackages).toBe(true)
})
