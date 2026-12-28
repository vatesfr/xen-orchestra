import { defineJobArg } from '@core/packages/job'

export type XoProxyUpgradeOptions = {
  force?: boolean
  ignoreRunningJobs?: boolean
}

export const xoProxyUpgradeOptionsArg = defineJobArg<XoProxyUpgradeOptions>({
  identify: false,
  toArray: false,
})
