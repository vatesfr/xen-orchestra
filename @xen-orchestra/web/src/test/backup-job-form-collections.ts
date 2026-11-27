import {
  backupRepositoryCollectionMock,
  mockXoBackupRepositoryCollection,
} from '@/test/mock-xo-backup-repository-collection.ts'
import { mockXoCollections, xoCollectionsMock } from '@/test/mock-xo-collections.ts'
import { mockXoProxyCollection, proxyCollectionMock } from '@/test/mock-xo-proxy-collection.ts'
import {
  mockXoVmBackupArchiveCollection,
  vmBackupArchiveCollectionMock,
} from '@/test/mock-xo-vm-backup-archive-collection.ts'
import { mockXoVmCollection, vmCollectionMock } from '@/test/mock-xo-vm-collection.ts'
import { mockXoVmDeviceCollections, vmDeviceCollectionsMock } from '@/test/mock-xo-vm-device-collections.ts'

// The collections a backup job form reads, mocked: call it at the top level of the test file
export function mockBackupJobFormCollections() {
  mockXoProxyCollection()
  mockXoBackupRepositoryCollection()
  mockXoVmCollection()
  mockXoCollections('pool', 'host', 'sr', 'pbd')
  mockXoVmDeviceCollections('vbd', 'vdi')
  mockXoVmBackupArchiveCollection()
}

export function resetBackupJobFormCollections() {
  proxyCollectionMock.reset()
  backupRepositoryCollectionMock.reset()
  vmCollectionMock.reset()
  xoCollectionsMock.reset()
  vmDeviceCollectionsMock.reset()
  vmBackupArchiveCollectionMock.reset()
}
