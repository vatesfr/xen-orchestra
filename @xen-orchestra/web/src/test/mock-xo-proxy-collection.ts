import type { FrontXoProxy } from '@/modules/proxy/remote-resources/use-xo-proxy-collection.ts'
import { defineCollectionMock } from '@/test/define-collection-mock.ts'

export const { state: proxyCollectionMock, mock: mockXoProxyCollection } = defineCollectionMock(
  () => import('@/modules/proxy/remote-resources/use-xo-proxy-collection.ts'),
  'useXoProxyCollection',
  { singular: 'Proxy', plural: 'Proxies', state: () => ({ proxies: [] as FrontXoProxy[] }) }
)
