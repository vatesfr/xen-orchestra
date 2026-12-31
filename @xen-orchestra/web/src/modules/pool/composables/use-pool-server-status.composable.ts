import { type FrontXoPool, useXoPoolCollection } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import { useXoServerCollection } from '@/modules/server/remote-resources/use-xo-server-collection.ts'

export function usePoolServerStatus() {
  const { hasPoolById } = useXoPoolCollection()
  const { serverByPool } = useXoServerCollection()

  function isPoolConnected(poolId: FrontXoPool['id']) {
    const status = serverByPool.value.get(poolId)?.[0]?.status

    return hasPoolById(poolId) && (status === undefined || status === 'connected')
  }

  return { isPoolConnected }
}
