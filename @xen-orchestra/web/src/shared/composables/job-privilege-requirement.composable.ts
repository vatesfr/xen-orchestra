import {
  type PrivilegeRequest,
  useCurrentUserPrivileges,
} from '@/modules/user/composables/use-current-user-privileges.composable.ts'
import { JobRestrictedError } from '@core/packages/job'
import type { SupportedResource } from '@xen-orchestra/acl'
import { useI18n } from 'vue-i18n'

export function useJobPrivilegeRequirement() {
  const { t } = useI18n()

  const { maybeCan, isAdmin } = useCurrentUserPrivileges()

  function requirePrivilege<TResource extends SupportedResource, TObject extends object>(
    request: Required<PrivilegeRequest<TResource, TObject>>
  ) {
    if (!maybeCan(request)) {
      throw new JobRestrictedError(t('permission-required'))
    }
  }

  function requireAdmin() {
    if (!isAdmin.value) {
      throw new JobRestrictedError(t('permission-required'))
    }
  }

  return { requirePrivilege, requireAdmin }
}
