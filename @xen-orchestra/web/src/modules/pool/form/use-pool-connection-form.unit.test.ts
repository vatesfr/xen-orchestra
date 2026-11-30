import { usePoolConnectionForm } from '@/modules/pool/form/use-pool-connection-form.ts'
import { itIsInvalid, itIsValid } from '@/test/form-cases.ts'
import { t } from '@/test/i18n.ts'
import { mountFilledFormComposable } from '@/test/mount-composable.ts'
import { dangerMessage } from '@core-test/field-messages.ts'

const REQUIRED_FIELDS = { host: '192.168.1.10', username: 'root', password: 'secret' }

function mountPoolConnectionForm(formData: Partial<ReturnType<typeof usePoolConnectionForm>['formData']> = {}) {
  return mountFilledFormComposable(usePoolConnectionForm, formData)
}

describe('validate', () => {
  itIsInvalid([
    {
      name: 'reports each missing required field with its own message',
      mountForm: () => mountPoolConnectionForm(),
      errors: {
        hostInputBindings: dangerMessage(t('ip-address-required')),
        usernameInputBindings: dangerMessage(t('username-required')),
        passwordInputBindings: dangerMessage(t('password-required')),
      },
    },
  ])

  itIsValid([
    {
      name: 'accepts a form whose required fields are filled',
      mountForm: () => mountPoolConnectionForm(REQUIRED_FIELDS),
      withoutErrors: ['hostInputBindings', 'usernameInputBindings', 'passwordInputBindings'],
    },
  ])
})

describe('payload', () => {
  it('carries every field and drops an empty http proxy', () => {
    const form = mountPoolConnectionForm(REQUIRED_FIELDS)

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
    expect(mountPoolConnectionForm({ httpProxy: 'http://proxy:3128' }).payload.httpProxy).toBe('http://proxy:3128')
  })
})
