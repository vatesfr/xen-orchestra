import type { FrontXoVbd } from '@/modules/vbd/remote-resources/use-xo-vbd-collection.ts'
import type { FrontXoVdi } from '@/modules/vdi/remote-resources/use-xo-vdi-collection.ts'
import type { FrontXoVdiSnapshot } from '@/modules/vdi/remote-resources/use-xo-vdi-snapshot-collection.ts'
import type { FrontXoVif } from '@/modules/vif/remote-resources/use-xo-vif-collection.ts'
import { createCollectionMock } from '@/test/define-collection-mock.ts'
import { defineMockState } from '@/test/shared-mocks.ts'
import { defineModuleMock, defineModuleMocks } from '@/test/spy-on-module.ts'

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

const useXoVbdCollection = createCollectionMock(vmDeviceCollectionsMock, {
  singular: 'Vbd',
  plural: 'Vbds',
})

const useXoVdiCollection = createCollectionMock(vmDeviceCollectionsMock, {
  singular: 'Vdi',
  plural: 'Vdis',
})

const useXoVdiSnapshotCollection = createCollectionMock(vmDeviceCollectionsMock, {
  singular: 'VdiSnapshot',
  plural: 'VdiSnapshots',
})

const useXoVifCollection = createCollectionMock(vmDeviceCollectionsMock, {
  singular: 'Vif',
  plural: 'Vifs',
})

// Replaces the modules of the given collections in every test of the file: call it at the top level of the test file
export const mockXoVmDeviceCollections = defineModuleMocks({
  vbd: defineModuleMock(
    () => import('@/modules/vbd/remote-resources/use-xo-vbd-collection.ts'),
    'useXoVbdCollection',
    useXoVbdCollection
  ),
  vdi: defineModuleMock(
    () => import('@/modules/vdi/remote-resources/use-xo-vdi-collection.ts'),
    'useXoVdiCollection',
    useXoVdiCollection
  ),
  vdiSnapshot: defineModuleMock(
    () => import('@/modules/vdi/remote-resources/use-xo-vdi-snapshot-collection.ts'),
    'useXoVdiSnapshotCollection',
    useXoVdiSnapshotCollection
  ),
  vif: defineModuleMock(
    () => import('@/modules/vif/remote-resources/use-xo-vif-collection.ts'),
    'useXoVifCollection',
    useXoVifCollection
  ),
})
