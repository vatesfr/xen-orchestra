import { enableXoUserOtpPayloadArg } from '@/modules/account/jobs/xo-user-otp-enable-args.ts'
import { useXoUserResource } from '@/modules/user/remote-resources/use-xo-user.ts'
import { fetchPost } from '@/shared/utils/fetch.util.ts'
import { defineJob, JobRunningError } from '@core/packages/job'
import { useI18n } from 'vue-i18n'

export type EnableXoUserOtpPayload = {
  secret: string
  otp: string
}

export const useXoUserOtpEnableJob = defineJob('user.enable-otp', [enableXoUserOtpPayloadArg], () => {
  const { t } = useI18n()

  const { $context } = useXoUserResource({}, () => 'me')

  return {
    async run(payload) {
      await fetchPost('users/me/actions/enable_otp?sync=true', payload)

      $context.forceReload()
    },

    validate(isRunning) {
      if (isRunning) {
        throw new JobRunningError(t('job:enable:in-progress'))
      }
    },
  }
})
