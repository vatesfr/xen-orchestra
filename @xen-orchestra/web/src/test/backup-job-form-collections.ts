import { mockXoBackupRepositoryCollection } from '@/test/mock-xo-backup-repository-collection.ts'
import { mockXoCollections } from '@/test/mock-xo-collections.ts'
import { mockXoProxyCollection } from '@/test/mock-xo-proxy-collection.ts'
import { mockXoVmBackupArchiveCollection } from '@/test/mock-xo-vm-backup-archive-collection.ts'
import { mockXoVmCollection } from '@/test/mock-xo-vm-collection.ts'
import { mockXoVmDeviceCollections } from '@/test/mock-xo-vm-device-collections.ts'

// The collections a backup job form reads, mocked: call it at the top level of the test file
export function mockBackupJobFormCollections() {
  mockXoProxyCollection()
  mockXoBackupRepositoryCollection()
  mockXoVmCollection()
  mockXoCollections('pool', 'host', 'sr', 'pbd')
  mockXoVmDeviceCollections('vbd', 'vdi')
  mockXoVmBackupArchiveCollection()
}
