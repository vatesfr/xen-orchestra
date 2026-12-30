import { useEditPasswordForm } from '@/modules/account/form/use-edit-password-form.ts'
import { requiredMessage } from '@/test/form-messages.ts'
import { mountComposableWithI18n } from '@/test/mount-composable.ts'
import { toDangerMessage } from '@core/utils/input-wrapper-message.util.ts'

function mountEditPasswordForm() {
  return mountComposableWithI18n(() => useEditPasswordForm())
}

type EditPasswordForm = ReturnType<typeof mountEditPasswordForm>

function fillForm(form: EditPasswordForm, oldPassword: string, newPassword: string, confirmPassword: string) {
  form.oldPasswordInputBindings['onUpdate:modelValue'](oldPassword)
  form.newPasswordInputBindings['onUpdate:modelValue'](newPassword)
  form.confirmPasswordInputBindings['onUpdate:modelValue'](confirmPassword)
}

describe('validateAndBuildPayload', () => {
  it('builds the payload from the old and the new passwords', async () => {
    const form = mountEditPasswordForm()
    fillForm(form, 'old-password', 'new-password', 'new-password')

    expect(await form.validateAndBuildPayload()).toEqual({ oldPassword: 'old-password', newPassword: 'new-password' })
  })

  it('rejects an empty form and reports the missing passwords on their fields', async () => {
    const form = mountEditPasswordForm()

    expect(await form.validateAndBuildPayload()).toBeUndefined()
    expect(form.oldPasswordInputBindings.error).toEqual(requiredMessage())
    expect(form.newPasswordInputBindings.error).toEqual(requiredMessage())
    expect(form.confirmPasswordInputBindings.error).toEqual(requiredMessage())
  })

  it('rejects a confirmation different from the new password', async () => {
    const form = mountEditPasswordForm()
    fillForm(form, 'old-password', 'new-password', 'another-password')

    expect(await form.validateAndBuildPayload()).toBeUndefined()
    expect(form.confirmPasswordInputBindings.error).toEqual(toDangerMessage(form.t('form:error:password-mismatch')))
  })
})
