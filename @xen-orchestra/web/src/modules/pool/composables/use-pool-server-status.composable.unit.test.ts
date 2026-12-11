import { usePoolServerStatus } from '@/modules/pool/composables/use-pool-server-status.composable.ts'
import type { FrontXoPool } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import type { FrontXoServer } from '@/modules/server/remote-resources/use-xo-server-collection.ts'
import { createPool } from '@/test/create-pool.ts'
import { createServer } from '@/test/create-server.ts'
import { mockXoCollections, xoCollectionsMock } from '@/test/mock-xo-collections.ts'
import { mockXoServerCollection, serverCollectionMock } from '@/test/mock-xo-server-collection.ts'
import { mountComposable } from '@/test/mount-composable.ts'

mockXoCollections('pool')

mockXoServerCollection()

const POOL = createPool({ id: 'pool-1' as FrontXoPool['id'] })

beforeEach(() => {
  xoCollectionsMock.reset()
  serverCollectionMock.reset()
})

function isPoolConnected(poolId: FrontXoPool['id']) {
  return mountComposable(() => usePoolServerStatus()).wrapper.vm.isPoolConnected(poolId)
}

function seedServer(status: FrontXoServer['status']) {
  serverCollectionMock.servers.value = [createServer({ poolId: POOL.id, status })]
}

describe('isPoolConnected', () => {
  it('is true when the pool is there and its server is connected', () => {
    xoCollectionsMock.pools.value = [POOL]
    seedServer('connected')

    expect(isPoolConnected(POOL.id)).toBe(true)
  })

  it('is true when the pool is there and its server is unknown', () => {
    xoCollectionsMock.pools.value = [POOL]

    expect(isPoolConnected(POOL.id)).toBe(true)
  })

  it.each(['connecting', 'disconnecting', 'disconnected'] as const)(
    'is false when the server of the pool is %s',
    status => {
      xoCollectionsMock.pools.value = [POOL]
      seedServer(status)

      expect(isPoolConnected(POOL.id)).toBe(false)
    }
  )

  it('is false when the pool is gone, even if its server is still connected', () => {
    seedServer('connected')

    expect(isPoolConnected(POOL.id)).toBe(false)
  })
})
