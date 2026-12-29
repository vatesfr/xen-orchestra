import { useV2vConnectionForm } from '@/modules/v2v/form/use-v2v-connection-form.ts'
import {
  createV2vHypervConnection,
  createV2vHypervRememberedConnection,
  createV2vRememberedConnection,
} from '@/test/create-v2v-connection.ts'
import { describeCredentialsErrorWiring } from '@/test/credentials-error-wiring.ts'
import { fillV2vConnectionForm } from '@/test/fill-v2v-connection-form.ts'
import { t } from '@/test/i18n.ts'
import { mountComposableWithI18n } from '@/test/mount-composable.ts'
import { mountWithSetup } from '@/test/mount-with-setup.ts'
import { toDangerMessage } from '@core/utils/input-wrapper-message.util.ts'
import { renderSelect } from '@core-test/mount-with-select.ts'
import { findSelectOptionLabels, findShownSelections, openSelect } from '@core-test/select.ts'
import { V2V_PLATFORM } from '@vates/types'
import { nextTick } from 'vue'

function mountConnectionForm() {
  return mountComposableWithI18n(() => useV2vConnectionForm())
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

describe('platform', () => {
  it('starts on VMware', () => {
    expect(mountConnectionForm().platform).toBe(V2V_PLATFORM.VMWARE)
  })

  it('moves the port to the WinRM one for Hyper-V, and back to HTTPS for VMware', () => {
    const form = mountConnectionForm()

    form.platform = V2V_PLATFORM.HYPERV

    expect(form.formData.port).toBe('5985')

    form.platform = V2V_PLATFORM.VMWARE

    expect(form.formData.port).toBe('443')
  })

  it('keeps a port the user has set', () => {
    const form = mountConnectionForm()
    form.formData.port = '8443'

    form.platform = V2V_PLATFORM.HYPERV

    expect(form.formData.port).toBe('8443')
  })
})

describe('platformSelectBindings', () => {
  function mountPlatformSelect() {
    return mountWithSetup(() => {
      const form = useV2vConnectionForm()

      return () => renderSelect(form.platformSelectBindings.value.id)
    })
  }

  it('labels the select of the platform', () => {
    const form = mountConnectionForm()

    expect(form.platformSelectBindings.label).toBe(form.t('type'))
  })

  it('offers VMware then Hyper-V, VMware selected', async () => {
    const wrapper = mountPlatformSelect()

    await openSelect(wrapper)

    expect(findSelectOptionLabels(wrapper)).toEqual([t('vmware'), t('hyperv')])
    expect(findShownSelections(wrapper)).toEqual([t('vmware')])
  })
})

describe('hasSslCheck', () => {
  it.each([
    [V2V_PLATFORM.VMWARE, true],
    [V2V_PLATFORM.HYPERV, false],
  ])('tells whether %s has a certificate to check (%s)', (platform, hasSslCheck) => {
    const form = mountConnectionForm()

    form.platform = platform

    expect(form.hasSslCheck).toBe(hasSslCheck)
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
  it('reports each missing required field with its own message', async () => {
    const form = mountConnectionForm()
    form.formData.port = ''

    expect(await form.validate()).toBe(false)
    expect(form.hostInputBindings.error).toEqual(toDangerMessage(form.t('host-required')))
    expect(form.portInputBindings.error).toEqual(toDangerMessage(form.t('port-required')))
    expect(form.usernameInputBindings.error).toEqual(toDangerMessage(form.t('username-required')))
    expect(form.passwordInputBindings.error).toEqual(toDangerMessage(form.t('password-required')))
  })

  it('reports a host made of spaces only as missing', async () => {
    const form = mountConnectionForm()
    fillV2vConnectionForm(form)
    form.formData.host = '   '

    expect(await form.validate()).toBe(false)
    expect(form.hostInputBindings.error).toEqual(toDangerMessage(form.t('host-required')))
  })

  it.each(['0', '65536', 'abc'])('reports the invalid port %s', async port => {
    const form = mountConnectionForm()
    fillV2vConnectionForm(form)
    form.formData.port = port

    expect(await form.validate()).toBe(false)
    expect(form.portInputBindings.error).toEqual(toDangerMessage(form.t('invalid-port')))
  })

  it.each(['1', '65535'])('accepts the port %s', async port => {
    const form = mountConnectionForm()
    fillV2vConnectionForm(form)
    form.formData.port = port

    expect(await form.validate()).toBe(true)
  })

  it('accepts a form whose fields are all valid', async () => {
    const form = mountConnectionForm()
    fillV2vConnectionForm(form)

    expect(await form.validate()).toBe(true)
  })
})

describe('connection', () => {
  it('builds the connection with a trimmed host and a numeric port', () => {
    const form = mountConnectionForm()
    fillV2vConnectionForm(form)
    Object.assign(form.formData, { host: ' vcenter.lab ', port: '8443', skipSslCheck: false })

    expect(form.connection).toEqual({
      host: 'vcenter.lab',
      port: 8443,
      username: 'migration@vsphere.local',
      password: 'secret',
      skipSslCheck: false,
    })
  })

  it('never skips the SSL check of a Hyper-V host, which has none', () => {
    const form = mountConnectionForm()
    const connection = createV2vHypervConnection()
    form.platform = V2V_PLATFORM.HYPERV
    fillV2vConnectionForm(form, connection)

    expect(form.formData.skipSslCheck).toBe(true)
    expect(form.connection).toEqual(connection)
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

  it('fills the form with the platform of a remembered connection, on its own port', () => {
    const form = mountConnectionForm()

    form.fill(createV2vHypervRememberedConnection({ port: 443 }))

    expect(form.platform).toBe(V2V_PLATFORM.HYPERV)
    expect(form.formData.port).toBe('443')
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

  it('goes back to VMware', () => {
    const form = mountConnectionForm()
    form.fill(createV2vHypervRememberedConnection())

    form.reset()

    expect(form.platform).toBe(V2V_PLATFORM.VMWARE)
    expect(form.formData.port).toBe('443')
  })
})

describeCredentialsErrorWiring(mountConnectionForm, fillV2vConnectionForm)
