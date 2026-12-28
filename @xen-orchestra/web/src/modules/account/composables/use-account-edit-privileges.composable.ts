import type { EditAccountFormData } from '@/modules/account/form/use-edit-account-form.ts'
import { useCurrentUserPrivileges } from '@/modules/user/composables/use-current-user-privileges.composable.ts'
import { userResourceFields } from '@/modules/user/remote-resources/use-xo-user.ts'
import { toComputed } from '@core/utils/to-computed.util.ts'
import type { XoUser } from '@vates/types'
import type { SupportedActions } from '@xen-orchestra/acl'
import { computed, type MaybeRefOrGetter } from 'vue'

export type AccountEditField = keyof EditAccountFormData

const ACCOUNT_EDIT_ACTIONS: Record<AccountEditField, SupportedActions<'user'>> = {
  username: 'update:username',
  firstname: 'update:firstname',
  lastname: 'update:lastname',
  email: 'update:name',
}

const ACCOUNT_EDIT_FIELDS: AccountEditField[] = ['username', 'firstname', 'lastname', 'email']

export function useAccountEditPrivileges(rawUser: MaybeRefOrGetter<XoUser>) {
  const user = toComputed(rawUser)

  const { cannot } = useCurrentUserPrivileges()

  const restrictedFields = computed(() =>
    ACCOUNT_EDIT_FIELDS.filter(field =>
      cannot({
        resource: 'user',
        action: ACCOUNT_EDIT_ACTIONS[field],
        objects: user.value,
        knownFields: userResourceFields,
      })
    )
  )

  const isEditAccountRestricted = computed(() => restrictedFields.value.length === ACCOUNT_EDIT_FIELDS.length)

  return {
    restrictedFields,
    isEditAccountRestricted,
  }
}
