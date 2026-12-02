import type { FrontXoProxy } from '@/modules/proxy/remote-resources/use-xo-proxy-collection.ts'

// The id of the proxy `createProxy` builds by default
export const PROXY_ID = 'proxy-1' as FrontXoProxy['id']

/**
 * Builds a fully-populated `FrontXoProxy` for use in tests. Pass `overrides` to
 * tweak only the fields relevant to the case under test.
 */
export function createProxy(overrides: Partial<FrontXoProxy> = {}): FrontXoProxy {
  return {
    id: PROXY_ID,
    name: 'Proxy 1',
    ...overrides,
  }
}
