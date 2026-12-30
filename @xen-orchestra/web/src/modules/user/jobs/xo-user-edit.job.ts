import { xoUserArg } from '@/modules/user/jobs/xo-user-args.ts'
import { editXoUserPayloadArg } from '@/modules/user/jobs/xo-user-edit-args.ts'
import { useXoUserResource } from '@/modules/user/remote-resources/use-xo-user.ts'
import { fetchPatch } from '@/shared/utils/fetch.util.ts'
import { defineJob, JobError, JobRunningError } from '@core/packages/job'
import { useI18n } from 'vue-i18n'

export type EditXoUserPayload = {
  name?: string
  username?: string
  firstname?: string
  lastname?: string
}

export const useXoUserEditJob = defineJob('user.edit', [xoUserArg, editXoUserPayloadArg], () => {
  const { t } = useI18n()

  const { $context } = useXoUserResource({}, () => 'me')

  return {
    async run(user, payload) {
      await fetchPatch(`users/${user.id}`, payload)

      $context.forceReload()
    },

    validate(isRunning, user) {
      if (isRunning) {
        throw new JobRunningError(t('job:edit:in-progress'))
      }

      if (user === undefined) {
        throw new JobError(t('job:arg:user-required'))
      }
    },
  }
})
