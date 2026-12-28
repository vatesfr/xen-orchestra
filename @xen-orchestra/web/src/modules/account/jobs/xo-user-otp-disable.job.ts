import { disableXoUserOtpPayloadArg } from '@/modules/account/jobs/xo-user-otp-disable-args.ts'
import { useXoUserResource } from '@/modules/user/remote-resources/use-xo-user.ts'
import { fetchPost } from '@/shared/utils/fetch.util.ts'
import { defineJob, JobRunningError } from '@core/packages/job'
import { useI18n } from 'vue-i18n'

export type DisableXoUserOtpPayload = {
  otp: string
}

export const useXoUserOtpDisableJob = defineJob('user.disable-otp', [disableXoUserOtpPayloadArg], () => {
  const { t } = useI18n()

  const { $context } = useXoUserResource({}, () => 'me')

  return {
    async run(payload) {
      await fetchPost('users/me/actions/disable_otp?sync=true', payload)

      $context.forceReload()
    },

    validate(isRunning) {
      if (isRunning) {
        throw new JobRunningError(t('job:disable:in-progress'))
      }
    },
  }
})
