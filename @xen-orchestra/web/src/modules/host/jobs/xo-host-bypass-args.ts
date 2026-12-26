import type { BypassParam } from '@/shared/utils/bypassable-refusal.util.ts'
import { defineJobArg } from '@core/packages/job'

export type XoHostBypassParams = Partial<Record<BypassParam, boolean>>

export const xoHostBypassArg = defineJobArg<XoHostBypassParams>({
  identify: false,
  toArray: false,
})
