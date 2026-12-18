import type { XoaProxy } from '@/modules/appliance/types/xoa-proxy.type.ts'

export function formatProxyAddress(proxy: XoaProxy): string {
  if (proxy.port === undefined) {
    return proxy.host
  }

  return `${proxy.host}:${proxy.port}`
}
