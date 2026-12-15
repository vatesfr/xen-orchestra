import type { FrontXoProxy } from '@/modules/proxy/remote-resources/use-xo-proxy-collection.ts'
import { defineJobArg } from '@core/packages/job'

export const xoProxyArg = defineJobArg<FrontXoProxy>({
  identify: (proxy: FrontXoProxy | undefined) => proxy?.id,
  toArray: false,
})

export const xoProxiesArg = defineJobArg({
  identify: (proxy: FrontXoProxy) => proxy.id,
  toArray: true,
})
