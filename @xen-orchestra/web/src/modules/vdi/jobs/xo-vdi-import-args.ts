import type { ImportVdiPayload } from '@/modules/vdi/jobs/xo-vdi-import.job.ts'
import { defineJobArg } from '@core/packages/job'

// Not identified: one import at a time, whatever the file
export const payloadArg = defineJobArg<ImportVdiPayload>({
  identify: false,
  toArray: false,
})
