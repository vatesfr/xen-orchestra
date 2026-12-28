import type { XenApiVbd } from '@/libs/xen-api/xen-api.types.ts'
import { defineJobArg } from '@core/packages/job'

export const vbdsArg = defineJobArg({
  identify: (vbd: XenApiVbd) => vbd.$ref,
  toArray: true,
})
