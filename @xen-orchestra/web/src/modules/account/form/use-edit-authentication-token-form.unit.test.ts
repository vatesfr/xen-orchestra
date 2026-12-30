import { useEditAuthenticationTokenForm } from '@/modules/account/form/use-edit-authentication-token-form.ts'
import { createAuthenticationToken } from '@/test/create-authentication-token.ts'
import { mountComposableWithI18n } from '@/test/mount-composable.ts'

function mountTokenForm(description?: string) {
  return mountComposableWithI18n(() => useEditAuthenticationTokenForm(createAuthenticationToken({ description })))
}

it('starts with the description of the token', () => {
  expect(mountTokenForm('CI').descriptionInputBindings.modelValue).toBe('CI')
})

it('starts empty for a token without description', () => {
  expect(mountTokenForm().descriptionInputBindings.modelValue).toBe('')
})

it('builds the payload from the edited description', () => {
  const form = mountTokenForm('CI')
  form.descriptionInputBindings['onUpdate:modelValue']('Deployment')

  expect(form.buildPayload()).toEqual({ description: 'Deployment' })
})
