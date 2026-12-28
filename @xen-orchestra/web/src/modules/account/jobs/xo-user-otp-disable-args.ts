import type { DisableXoUserOtpPayload } from '@/modules/account/jobs/xo-user-otp-disable.job.ts'
import { defineJobArg } from '@core/packages/job'

export const disableXoUserOtpPayloadArg = defineJobArg<DisableXoUserOtpPayload>({
  identify: false,
  toArray: false,
})
