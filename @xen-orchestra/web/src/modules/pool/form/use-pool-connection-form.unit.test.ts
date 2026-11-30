import { usePoolConnectionForm } from '@/modules/pool/form/use-pool-connection-form.ts'
import { itIsInvalid } from '@/test/form-cases.ts'
import { t } from '@/test/i18n.ts'
import { mountComposableWithI18n } from '@/test/mount-composable.ts'
import { dangerMessage } from '@core-test/field-messages.ts'

function mountPoolConnectionForm() {
  return mountComposableWithI18n(() => usePoolConnectionForm())
}

type PoolConnectionForm = ReturnType<typeof mountPoolConnectionForm>

function fillRequiredFields(form: PoolConnectionForm) {
  Object.assign(form.formData, { host: '192.168.1.10', username: 'root', password: 'secret' })
}

describe('validate', () => {
  itIsInvalid([
    {
      name: 'reports each missing required field with its own message',
      mountForm: mountPoolConnectionForm,
      errors: {
        hostInputBindings: dangerMessage(t('ip-address-required')),
        usernameInputBindings: dangerMessage(t('username-required')),
        passwordInputBindings: dangerMessage(t('password-required')),
      },
    },
  ])

  it('accepts a form whose required fields are filled', async () => {
    const form = mountPoolConnectionForm()
    fillRequiredFields(form)

    expect(await form.validate()).toBe(true)
    expect(form.hostInputBindings.error).toBeUndefined()
    expect(form.usernameInputBindings.error).toBeUndefined()
    expect(form.passwordInputBindings.error).toBeUndefined()
  })
})

describe('payload', () => {
  it('carries every field and drops an empty http proxy', () => {
    const form = mountPoolConnectionForm()
    fillRequiredFields(form)

    expect(form.payload).toEqual({
      host: '192.168.1.10',
      httpProxy: undefined,
      username: 'root',
      password: 'secret',
      readOnly: false,
      allowUnauthorized: false,
    })
  })

  it('keeps a filled http proxy', () => {
    const form = mountPoolConnectionForm()
    form.formData.httpProxy = 'http://proxy:3128'

    expect(form.payload.httpProxy).toBe('http://proxy:3128')
  })
})
