import { useV2vConnectionForm } from '@/modules/v2v/form/use-v2v-connection-form.ts'
import { createV2vRememberedConnection } from '@/test/create-v2v-connection.ts'
import { describeCredentialsErrorWiring } from '@/test/credentials-error-wiring.ts'
import { fillV2vConnectionForm } from '@/test/fill-v2v-connection-form.ts'
import { itIsInvalid, itIsValid } from '@/test/form-cases.ts'
import { t } from '@/test/i18n.ts'
import { mountComposableWithI18n } from '@/test/mount-composable.ts'
import { dangerMessage } from '@core-test/field-messages.ts'
import { nextTick } from 'vue'

function mountConnectionForm() {
  return mountComposableWithI18n(() => useV2vConnectionForm())
}

// The form filled with a valid connection, then with `formData`
function mountFilledConnectionForm(formData: Partial<ReturnType<typeof mountConnectionForm>['formData']> = {}) {
  const form = mountConnectionForm()
  fillV2vConnectionForm(form)
  Object.assign(form.formData, formData)

  return form
}

describe('formData', () => {
  it('starts on port 443, skipping the SSL check, without remembering the connection', () => {
    expect(mountConnectionForm().formData).toEqual({
      host: '',
      port: '443',
      username: '',
      password: '',
      skipSslCheck: true,
      remember: false,
    })
  })
})

describe.each(['hostInputBindings', 'portInputBindings', 'usernameInputBindings', 'passwordInputBindings'] as const)(
  '%s',
  bindingsName => {
    it('is required', () => {
      expect(mountConnectionForm()[bindingsName].required).toBe(true)
    })

    it('shows no error before the form is submitted', () => {
      expect(mountConnectionForm()[bindingsName].error).toBeUndefined()
    })
  }
)

describe('validate', () => {
  itIsInvalid([
    {
      name: 'reports each missing required field with its own message',
      mountForm: () => {
        const form = mountConnectionForm()
        form.formData.port = ''

        return form
      },
      errors: {
        hostInputBindings: dangerMessage(t('host-required')),
        portInputBindings: dangerMessage(t('port-required')),
        usernameInputBindings: dangerMessage(t('username-required')),
        passwordInputBindings: dangerMessage(t('password-required')),
      },
    },
    {
      name: 'reports a host made of spaces only as missing',
      mountForm: () => mountFilledConnectionForm({ host: '   ' }),
      errors: { hostInputBindings: dangerMessage(t('host-required')) },
    },
    ...['0', '65536', 'abc'].map(port => ({
      name: `reports the invalid port ${port}`,
      mountForm: () => mountFilledConnectionForm({ port }),
      errors: { portInputBindings: dangerMessage(t('invalid-port')) },
    })),
  ])

  itIsValid([
    ...['1', '65535'].map(port => ({
      name: `accepts the port ${port}`,
      mountForm: () => mountFilledConnectionForm({ port }),
    })),
    { name: 'accepts a form whose fields are all valid', mountForm: () => mountFilledConnectionForm() },
  ])
})

describe('connection', () => {
  it('builds the connection with a trimmed host and a numeric port', () => {
    const form = mountFilledConnectionForm({ host: ' vcenter.lab ', port: '8443', skipSslCheck: false })

    expect(form.connection).toEqual({
      host: 'vcenter.lab',
      port: 8443,
      username: 'migration@vsphere.local',
      password: 'secret',
      skipSslCheck: false,
    })
  })
})

describe('fill', () => {
  it('fills the form with a remembered connection and keeps remembering it with its password', () => {
    const form = mountConnectionForm()

    form.fill(createV2vRememberedConnection({ host: 'esxi.lab', port: 8443, skipSslCheck: false }))

    expect(form.formData).toEqual({
      host: 'esxi.lab',
      port: '8443',
      username: 'migration@vsphere.local',
      password: 'secret',
      skipSslCheck: false,
      remember: true,
    })
  })

  it('leaves the password empty and stops remembering when the password was not remembered', () => {
    const form = mountConnectionForm()

    form.fill(createV2vRememberedConnection({ password: undefined }))

    expect(form.formData.password).toBe('')
    expect(form.formData.remember).toBe(false)
  })
})

describe('reset', () => {
  it('restores the initial values and clears the errors', async () => {
    const form = mountConnectionForm()
    form.fill(createV2vRememberedConnection())
    form.formData.password = ''
    await form.validate()

    form.reset()
    await nextTick()

    expect(form.formData).toEqual(mountConnectionForm().formData)
    expect(form.passwordInputBindings.error).toBeUndefined()
  })
})

describeCredentialsErrorWiring(mountConnectionForm, fillV2vConnectionForm)
