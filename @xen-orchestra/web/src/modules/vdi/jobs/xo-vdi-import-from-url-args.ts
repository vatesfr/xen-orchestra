import type { ImportVdiFromUrlPayload } from '@/modules/vdi/jobs/xo-vdi-import-from-url.job.ts'
import { defineJobArg } from '@core/packages/job'

// Not identified: the server does the download, so the imports never wait for one another
export const payloadArg = defineJobArg<ImportVdiFromUrlPayload>({
  identify: false,
  toArray: false,
})
