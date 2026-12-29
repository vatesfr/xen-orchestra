import { useEditAccountForm } from '@/modules/account/form/use-edit-account-form.ts'
import { createPrivilege } from '@/test/create-privilege.ts'
import { createUser } from '@/test/create-user.ts'
import { currentUserMock } from '@/test/mock-xo-current-user.ts'
import { mountComposableWithI18n } from '@/test/mount-composable.ts'
import { toDangerMessage } from '@core/utils/input-wrapper-message.util.ts'
import type { XoUser } from '@vates/types'

function mountEditAccountForm(user: XoUser) {
  return mountComposableWithI18n(() => useEditAccountForm(user))
}

const user = createUser({ username: 'jane', firstname: 'Jane', lastname: 'Doe', email: 'jane@example.org' })

describe('inputs', () => {
  it('start with the values of the user', () => {
    const form = mountEditAccountForm(user)

    expect(form.usernameInputBindings.modelValue).toBe('jane')
    expect(form.firstnameInputBindings.modelValue).toBe('Jane')
    expect(form.lastnameInputBindings.modelValue).toBe('Doe')
    expect(form.emailInputBindings.modelValue).toBe('jane@example.org')
  })

  it('fall back to the deprecated name when the user has no username', () => {
    const form = mountEditAccountForm(createUser({ username: undefined, name: 'legacy' }))

    expect(form.usernameInputBindings.modelValue).toBe('legacy')
  })

  it('start empty for the missing names', () => {
    const form = mountEditAccountForm(createUser({ firstname: undefined, lastname: undefined }))

    expect(form.firstnameInputBindings.modelValue).toBe('')
    expect(form.lastnameInputBindings.modelValue).toBe('')
  })
})

describe('validateAndBuildPayload', () => {
  it('only holds the edited fields', async () => {
    const form = mountEditAccountForm(user)
    form.firstnameInputBindings['onUpdate:modelValue']('Janet')

    expect(await form.validateAndBuildPayload()).toEqual({ firstname: 'Janet' })
  })

  it('sends the email as the name of the user, which the API reads it from', async () => {
    const form = mountEditAccountForm(user)
    form.emailInputBindings['onUpdate:modelValue']('new@example.org')

    expect(await form.validateAndBuildPayload()).toEqual({ name: 'new@example.org' })
  })

  it('rejects an empty username', async () => {
    const form = mountEditAccountForm(user)
    form.usernameInputBindings['onUpdate:modelValue']('')

    expect(await form.validateAndBuildPayload()).toBeUndefined()
    expect(form.usernameInputBindings.error).toEqual(toDangerMessage(form.t('username-required')))
  })

  it('rejects an empty email', async () => {
    const form = mountEditAccountForm(user)
    form.emailInputBindings['onUpdate:modelValue']('')

    expect(await form.validateAndBuildPayload()).toBeUndefined()
    expect(form.emailInputBindings.error).toEqual(toDangerMessage(form.t('email-mandatory')))
  })

  it('rejects a new email with an invalid format', async () => {
    const form = mountEditAccountForm(user)
    form.emailInputBindings['onUpdate:modelValue']('not-an-email')

    expect(await form.validateAndBuildPayload()).toBeUndefined()
    expect(form.emailInputBindings.error).toEqual(toDangerMessage(form.t('invalid-email')))
  })

  it('keeps an unchanged email that is not an address, so that the other fields stay editable', async () => {
    const form = mountEditAccountForm({ ...user, email: 'admin' })
    form.firstnameInputBindings['onUpdate:modelValue']('Janet')

    expect(await form.validateAndBuildPayload()).toEqual({ firstname: 'Janet' })
  })
})

describe('privileges', () => {
  it('disables the fields the user is not allowed to update and explains why', () => {
    currentUserMock.logInUser([createPrivilege({ resource: 'user', action: 'update:firstname' })])

    const form = mountEditAccountForm(user)
    const restricted = { disabled: true, disabledReason: form.t('permission-required') }

    expect(form.firstnameInputBindings).toMatchObject({ disabled: false, disabledReason: undefined })
    expect(form.usernameInputBindings).toMatchObject(restricted)
    expect(form.lastnameInputBindings).toMatchObject(restricted)
    expect(form.emailInputBindings).toMatchObject(restricted)
  })
})
