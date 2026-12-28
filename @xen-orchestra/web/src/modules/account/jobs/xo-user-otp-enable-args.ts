import type { EnableXoUserOtpPayload } from '@/modules/account/jobs/xo-user-otp-enable.job.ts'
import { defineJobArg } from '@core/packages/job'

export const enableXoUserOtpPayloadArg = defineJobArg<EnableXoUserOtpPayload>({
  identify: false,
  toArray: false,
})
