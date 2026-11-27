import type { FrontXoPool } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import type { FrontXoServer } from '@/modules/server/remote-resources/use-xo-server-collection.ts'
import { defineCollectionMock } from '@/test/define-collection-mock.ts'
import { computedGroupBy } from '@/test/group-by.ts'

// As in the real collection, a server of no pool is in no group
const serverCollection = defineCollectionMock(
  () => import('@/modules/server/remote-resources/use-xo-server-collection.ts'),
  'useXoServerCollection',
  {
    singular: 'Server',
    plural: 'Servers',
    state: () => ({ servers: [] as FrontXoServer[], areServersReady: true }),
    extra: ({ servers }) => ({
      serverByPool: computedGroupBy(
        servers,
        server => server.poolId as FrontXoPool['id'],
        server => server.poolId !== undefined
      ),
    }),
  }
)

// Shared state of the mocked server collection: a test sets the servers it needs
export const serverCollectionMock = serverCollection.state

// Replaces the module in every test of the file: call it at the top level of the test file
export const mockXoServerCollection = serverCollection.mock
