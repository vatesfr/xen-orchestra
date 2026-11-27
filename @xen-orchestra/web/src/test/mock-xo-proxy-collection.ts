import type { FrontXoProxy } from '@/modules/proxy/remote-resources/use-xo-proxy-collection.ts'
import { defineCollectionMock } from '@/test/define-collection-mock.ts'

const proxyCollection = defineCollectionMock(
  () => import('@/modules/proxy/remote-resources/use-xo-proxy-collection.ts'),
  'useXoProxyCollection',
  { singular: 'Proxy', plural: 'Proxies', state: () => ({ proxies: [] as FrontXoProxy[] }) }
)

// Shared state of the mocked proxy collection: a test sets the proxies it needs
export const proxyCollectionMock = proxyCollection.state

// Replaces the module in every test of the file: call it at the top level of the test file
export const mockXoProxyCollection = proxyCollection.mock
