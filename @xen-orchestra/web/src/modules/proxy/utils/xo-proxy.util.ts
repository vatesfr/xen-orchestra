import type { FrontXoProxy } from '@/modules/proxy/remote-resources/use-xo-proxy-collection.ts'

export function getProxiesModalTextArgs(proxies: FrontXoProxy[]) {
  return { n: proxies.length, name: proxies[0]?.name }
}
