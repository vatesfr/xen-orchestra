import {
  type AccountEditField,
  useAccountEditPrivileges,
} from '@/modules/account/composables/use-account-edit-privileges.composable.ts'
import type { EditXoUserPayload } from '@/modules/user/jobs/xo-user-edit.job.ts'
import { applyIf, email, required, withMessage } from '@core/packages/form-validation'
import { useValidatedForm } from '@core/packages/validated-form'
import type { XoUser } from '@vates/types'
import { reactive } from 'vue'
import { useI18n } from 'vue-i18n'

export type EditAccountFormData = {
  username: string
  firstname: string
  lastname: string
  email: string
}

export function useEditAccountForm(user: XoUser) {
  const { t } = useI18n()

  const formData = reactive<EditAccountFormData>({
    username: user.username ?? user.name ?? '',
    firstname: user.firstname ?? '',
    lastname: user.lastname ?? '',
    email: user.email,
  })

  const { useField, validate, isChanged, isEdited } = useValidatedForm(formData, {
    errors: {
      onSubmit: () => ({
        username: { required: withMessage(required, () => t('username-required')) },
        email: {
          required: withMessage(required, () => t('email-mandatory')),
          email: withMessage(
            applyIf(() => formData.email !== user.email, email),
            () => t('invalid-email')
          ),
        },
      }),
    },
  })

  const { restrictedFields } = useAccountEditPrivileges(user)

  function isRestricted(field: AccountEditField) {
    return restrictedFields.value.includes(field)
  }

  function getDisabledReason(field: AccountEditField) {
    return isRestricted(field) ? t('permission-required') : undefined
  }

  async function validateAndBuildPayload(): Promise<EditXoUserPayload | undefined> {
    const valid = await validate()

    if (!valid) {
      return undefined
    }

    return {
      ...(isChanged('username') && { username: formData.username }),
      ...(isChanged('firstname') && { firstname: formData.firstname }),
      ...(isChanged('lastname') && { lastname: formData.lastname }),
      ...(isChanged('email') && { name: formData.email }),
    }
  }

  return {
    validateAndBuildPayload,
    usernameInputBindings: useField('username', () => ({
      label: t('username'),
      required: true,
      edited: isEdited('username'),
      disabled: isRestricted('username'),
      disabledReason: getDisabledReason('username'),
    })),
    firstnameInputBindings: useField('firstname', () => ({
      label: t('first-name'),
      edited: isEdited('firstname'),
      disabled: isRestricted('firstname'),
      disabledReason: getDisabledReason('firstname'),
    })),
    lastnameInputBindings: useField('lastname', () => ({
      label: t('last-name'),
      edited: isEdited('lastname'),
      disabled: isRestricted('lastname'),
      disabledReason: getDisabledReason('lastname'),
    })),
    emailInputBindings: useField('email', () => ({
      label: t('email-address'),
      required: true,
      edited: isEdited('email'),
      disabled: isRestricted('email'),
      disabledReason: getDisabledReason('email'),
    })),
  }
}
