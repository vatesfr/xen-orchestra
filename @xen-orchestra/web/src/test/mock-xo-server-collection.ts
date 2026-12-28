import type { FrontXoPool } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import type {
  FrontXoServer,
  useXoServerCollection as realUseXoServerCollection,
} from '@/modules/server/remote-resources/use-xo-server-collection.ts'
import { createMockCollection } from '@/test/find-by-id.ts'
import { groupBy } from '@/test/group-by.ts'
import { mockModule } from '@/test/spy-on-module.ts'
import { computed, ref } from 'vue'

// Shared state of the mocked server collection: a test sets the servers it needs, reset it in `beforeEach`
export const serverCollectionMock = {
  servers: ref<FrontXoServer[]>([]),
  areServersReady: ref(true),
  reset() {
    this.servers.value = []
    this.areServersReady.value = true
  },
}

// Mocked with `mockXoServerCollection()`: as in the real collection, `serverByPool` leaves out the servers of no pool
export const useXoServerCollection = (() => ({
  ...createMockCollection('Server', 'Servers', serverCollectionMock.servers, serverCollectionMock.areServersReady),
  serverByPool: computed(() =>
    groupBy(
      serverCollectionMock.servers.value.filter(server => server.poolId !== undefined),
      server => server.poolId as FrontXoPool['id']
    )
  ),
})) as unknown as typeof realUseXoServerCollection

// Replaces the module in every test of the file: call it at the top level of the test file
export function mockXoServerCollection() {
  mockModule(
    import('@/modules/server/remote-resources/use-xo-server-collection.ts'),
    () => import('@/test/mock-xo-server-collection.ts')
  )
}
