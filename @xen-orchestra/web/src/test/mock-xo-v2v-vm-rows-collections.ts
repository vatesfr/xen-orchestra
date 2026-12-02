import type { FrontXoVmSnapshot } from '@/modules/snapshot/components/remote-resources/use-xo-vm-snapshot-collection.ts'
import { defineCollectionMock } from '@/test/define-collection-mock.ts'
import { mockXoTaskCollection, taskCollectionMock } from '@/test/mock-xo-task-collection.ts'
import { mockXoVmCollection, vmCollectionMock } from '@/test/mock-xo-vm-collection.ts'

const snapshotCollection = defineCollectionMock(
  () => import('@/modules/snapshot/components/remote-resources/use-xo-vm-snapshot-collection.ts'),
  'useXoVmSnapshotCollection',
  {
    singular: 'Snapshot',
    plural: 'Snapshots',
    state: () => ({ snapshots: [] as FrontXoVmSnapshot[], areSnapshotsReady: true }),
  }
)

// Shared state of the mocked collections the V2V VM rows are built from: a test sets the objects it needs. The VMs
// are those of `mock-xo-vm-collection.ts`, the tasks those of `mock-xo-task-collection.ts`
export const v2vVmRowsCollectionsMock = {
  vms: vmCollectionMock.vms,
  areVmsReady: vmCollectionMock.areVmsReady,
  tasks: taskCollectionMock.tasks,
  areTasksReady: taskCollectionMock.areTasksReady,
  snapshots: snapshotCollection.state.snapshots,
  areSnapshotsReady: snapshotCollection.state.areSnapshotsReady,
}

// Replaces the three collection modules in every test of the file: call it at the top level of the test file
export function mockXoV2vVmRowsCollections() {
  snapshotCollection.mock()
  mockXoTaskCollection()
  mockXoVmCollection()
}
