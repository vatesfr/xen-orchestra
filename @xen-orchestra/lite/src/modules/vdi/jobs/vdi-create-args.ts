import type { NewVdiPayload } from '@/modules/vdi/jobs/vdi-create.job.ts'
import { defineJobArg } from '@core/packages/job'

export const newVdiPayloadArg = defineJobArg<NewVdiPayload>({
  identify: payload => payload.vmRef,
  toArray: true,
})
