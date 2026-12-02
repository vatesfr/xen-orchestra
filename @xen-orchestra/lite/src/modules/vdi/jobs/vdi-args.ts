import type { XenApiVdi } from '@/libs/xen-api/xen-api.types.ts'
import { defineJobArg } from '@core/packages/job'

export const vdisArg = defineJobArg({
  identify: (vdi: XenApiVdi) => vdi.$ref,
  toArray: true,
})
