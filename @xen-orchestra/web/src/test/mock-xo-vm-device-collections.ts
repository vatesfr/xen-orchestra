import type {
  FrontXoVbd,
  useXoVbdCollection as realUseXoVbdCollection,
} from '@/modules/vbd/remote-resources/use-xo-vbd-collection.ts'
import type {
  FrontXoVdi,
  useXoVdiCollection as realUseXoVdiCollection,
} from '@/modules/vdi/remote-resources/use-xo-vdi-collection.ts'
import type {
  FrontXoVdiSnapshot,
  useXoVdiSnapshotCollection as realUseXoVdiSnapshotCollection,
} from '@/modules/vdi/remote-resources/use-xo-vdi-snapshot-collection.ts'
import type {
  FrontXoVif,
  useXoVifCollection as realUseXoVifCollection,
} from '@/modules/vif/remote-resources/use-xo-vif-collection.ts'
import { createCollectionMock } from '@/test/define-collection-mock.ts'
import { defineMockState } from '@/test/shared-mocks.ts'
import { defineModuleMocks } from '@/test/spy-on-module.ts'

// Shared state of the mocked collections of the disks and network interfaces of XO VMs: a test sets the objects it
// needs
export const vmDeviceCollectionsMock = defineMockState(() => ({
  vbds: [] as FrontXoVbd[],
  areVbdsReady: true,
  vdis: [] as FrontXoVdi[],
  areVdisReady: true,
  vdiSnapshots: [] as FrontXoVdiSnapshot[],
  vifs: [] as FrontXoVif[],
  areVifsReady: true,
}))

// Mocked with `mockXoVmDeviceCollections(...collections)`: every mocked module picks its own export
export const useXoVbdCollection = createCollectionMock(vmDeviceCollectionsMock, {
  singular: 'Vbd',
  plural: 'Vbds',
}) as unknown as typeof realUseXoVbdCollection

export const useXoVdiCollection = createCollectionMock(vmDeviceCollectionsMock, {
  singular: 'Vdi',
  plural: 'Vdis',
}) as unknown as typeof realUseXoVdiCollection

export const useXoVdiSnapshotCollection = createCollectionMock(vmDeviceCollectionsMock, {
  singular: 'VdiSnapshot',
  plural: 'VdiSnapshots',
}) as unknown as typeof realUseXoVdiSnapshotCollection

export const useXoVifCollection = createCollectionMock(vmDeviceCollectionsMock, {
  singular: 'Vif',
  plural: 'Vifs',
}) as unknown as typeof realUseXoVifCollection

// Replaces the modules of the given collections in every test of the file: call it at the top level of the test file
export const mockXoVmDeviceCollections = defineModuleMocks(
  {
    vbd: () => import('@/modules/vbd/remote-resources/use-xo-vbd-collection.ts'),
    vdi: () => import('@/modules/vdi/remote-resources/use-xo-vdi-collection.ts'),
    vdiSnapshot: () => import('@/modules/vdi/remote-resources/use-xo-vdi-snapshot-collection.ts'),
    vif: () => import('@/modules/vif/remote-resources/use-xo-vif-collection.ts'),
  },
  () => import('@/test/mock-xo-vm-device-collections.ts')
)
