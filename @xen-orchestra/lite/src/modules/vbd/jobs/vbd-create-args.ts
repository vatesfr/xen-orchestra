import type { NewVbdPayload } from '@/modules/vbd/jobs/vbd-create.job.ts'
import { defineJobArg } from '@core/packages/job'

export const newVbdPayloadArg = defineJobArg<NewVbdPayload>({
  identify: payload => payload.vdiRef,
  toArray: true,
})
