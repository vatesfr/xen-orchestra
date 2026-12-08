import type { FrontXoProxy } from '@/modules/proxy/remote-resources/use-xo-proxy-collection.ts'
import { defineJobArg } from '@core/packages/job'

export type XoProxyUpgradeOptions = {
  force?: boolean
  ignoreRunningJobs?: boolean
}

export type XoProxyEditPayload = {
  name?: string
  address?: string | null
  vmUuid?: string | null
}

export const xoProxyArg = defineJobArg<FrontXoProxy>({
  identify: (proxy: FrontXoProxy | undefined) => proxy?.id,
  toArray: false,
})

export const xoProxiesArg = defineJobArg({
  identify: (proxy: FrontXoProxy) => proxy.id,
  toArray: true,
})

export const xoProxyUpgradeOptionsArg = defineJobArg<XoProxyUpgradeOptions>({
  identify: false,
  toArray: false,
})

export const xoProxyEditPayloadArg = defineJobArg<XoProxyEditPayload | undefined>({
  identify: false,
  toArray: false,
})
