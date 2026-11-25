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

// `validate` reports a missing proxy, but the job identifies its arguments before
export const xoProxyArg = defineJobArg<FrontXoProxy>({
  identify: (proxy: FrontXoProxy | undefined) => proxy?.id,
  toArray: false,
})

export const xoProxyUpgradeOptionsArg = defineJobArg<XoProxyUpgradeOptions>({
  identify: false,
  toArray: false,
})

export const xoProxyEditPayloadArg = defineJobArg<XoProxyEditPayload | undefined>({
  identify: false,
  toArray: false,
})
