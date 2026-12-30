import { sshKeyPayloadArg } from '@/modules/account/jobs/xo-ssh-key-create-args.ts'
import { xoUserArg } from '@/modules/user/jobs/xo-user-args.ts'
import { userResourceFields, useXoUserResource } from '@/modules/user/remote-resources/use-xo-user.ts'
import { getXoUserPreferencesWithSshKeys, getXoUserSshKeys } from '@/modules/user/utils/xo-user.util.ts'
import { useJobPrivilegeRequirement } from '@/shared/composables/job-privilege-requirement.composable.ts'
import { fetchPatch } from '@/shared/utils/fetch.util.ts'
import { defineJob, JobError, JobRunningError } from '@core/packages/job'
import { useI18n } from 'vue-i18n'

export const useXoSshKeyCreateJob = defineJob('ssh-key.create', [xoUserArg, sshKeyPayloadArg], () => {
  const { t } = useI18n()

  const { $context } = useXoUserResource({}, () => 'me')

  const { requirePrivilege } = useJobPrivilegeRequirement()

  return {
    async run(user, sshKey) {
      await fetchPatch(`users/${user.id}`, {
        preferences: getXoUserPreferencesWithSshKeys(user, [...getXoUserSshKeys(user), sshKey]),
      })

      $context.forceReload()
    },

    validate(isRunning, user, sshKey) {
      if (isRunning) {
        throw new JobRunningError(t('job:create:in-progress'))
      }

      if (user === undefined) {
        throw new JobError(t('job:arg:user-required'))
      }

      requirePrivilege({
        resource: 'user',
        action: 'update:preferences',
        objects: user,
        knownFields: userResourceFields,
      })

      if (sshKey === undefined) {
        return
      }

      if (sshKey.key === '') {
        throw new JobError(t('job:ssh-key-create:key-required'))
      }

      if (getXoUserSshKeys(user).some(({ key }) => key === sshKey.key)) {
        throw new JobError(t('job:ssh-key-create:key-already-exists'))
      }
    },
  }
})
