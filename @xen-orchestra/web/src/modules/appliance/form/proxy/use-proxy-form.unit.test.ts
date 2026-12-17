import { useProxyForm } from '@/modules/appliance/form/proxy/use-proxy-form.ts'
import type { XoaProxy } from '@/modules/appliance/types/xoa-proxy.type.ts'
import { mountComposableWithI18n } from '@/test/mount-composable.ts'
import { MAX_PORT, MIN_PORT } from '@core/packages/form-validation'
import { toDangerMessage } from '@core/utils/input-wrapper-message.util.ts'
import { flushPromises } from '@vue/test-utils'
import { nextTick } from 'vue'

const PROXY: XoaProxy = { protocol: 'http:', host: 'proxy.example.org', port: 3128, username: 'admin' }

const VALID_HOSTS = ['192.168.1.10', 'proxy', 'proxy.example.org.']

const INVALID_HOSTS = [
  'proxy example.org',
  'proxy.example.org:8080',
  'http://proxy.example.org',
  'proxy.example.org/path',
  'user@proxy.example.org',
]

function mountProxyForm(proxy?: XoaProxy) {
  return mountComposableWithI18n(() => useProxyForm(proxy))
}

type ProxyForm = ReturnType<typeof mountProxyForm>

async function fillForm(
  form: ProxyForm,
  { host = 'proxy.example.org', port = 3128, username = '', password = '' } = {}
) {
  form.hostInputBindings['onUpdate:modelValue'](host)
  form.portInputBindings['onUpdate:modelValue'](port)
  form.usernameInputBindings['onUpdate:modelValue'](username)
  form.passwordInputBindings['onUpdate:modelValue'](password)
  await nextTick()
}

describe('initial values', () => {
  it('is empty without proxy', () => {
    const form = mountProxyForm()

    expect(form.hostInputBindings.modelValue).toBe('')
    expect(form.portInputBindings.modelValue).toBeUndefined()
    expect(form.usernameInputBindings.modelValue).toBe('')
    expect(form.passwordInputBindings.modelValue).toBe('')
  })

  it('is filled with the proxy, without its password', () => {
    const form = mountProxyForm(PROXY)

    expect(form.hostInputBindings.modelValue).toBe('proxy.example.org')
    expect(form.portInputBindings.modelValue).toBe(3128)
    expect(form.usernameInputBindings.modelValue).toBe('admin')
    expect(form.passwordInputBindings.modelValue).toBe('')
  })

  it('leaves the port empty when the proxy has none', () => {
    const form = mountProxyForm({ protocol: 'http:', host: 'proxy.example.org' })

    expect(form.portInputBindings.modelValue).toBeUndefined()
  })
})

describe('validateAndBuildPayload', () => {
  it('builds an http payload with a numeric port and without empty credentials', async () => {
    const form = mountProxyForm()
    await fillForm(form)

    expect(await form.validateAndBuildPayload()).toEqual({ protocol: 'http:', host: 'proxy.example.org', port: 3128 })
  })

  it('keeps the filled credentials', async () => {
    const form = mountProxyForm()
    await fillForm(form, { username: 'admin', password: 'secret' })

    expect(await form.validateAndBuildPayload()).toEqual({
      protocol: 'http:',
      host: 'proxy.example.org',
      port: 3128,
      username: 'admin',
      password: 'secret',
    })
  })

  it('keeps the protocol of the edited proxy', async () => {
    const form = mountProxyForm({ ...PROXY, protocol: 'socks5:' })
    await fillForm(form, { username: 'admin', password: 'secret' })

    expect(await form.validateAndBuildPayload()).toMatchObject({ protocol: 'socks5:' })
  })

  it('builds no payload when empty, and reports the host and the port', async () => {
    const form = mountProxyForm()

    expect(await form.validateAndBuildPayload()).toBeUndefined()
    await flushPromises()
    expect(form.hostInputBindings.error).toEqual(toDangerMessage(form.t('appliance:proxy-host-required')))
    expect(form.portInputBindings.error).toEqual(toDangerMessage(form.t('port-required')))
  })

  it.each(VALID_HOSTS)('accepts %s as host', async host => {
    const form = mountProxyForm()
    await fillForm(form, { host })

    expect(await form.validateAndBuildPayload()).toMatchObject({ host })
  })

  it.each(INVALID_HOSTS)('builds no payload with %s as host, and reports it', async host => {
    const form = mountProxyForm()
    await fillForm(form, { host })

    expect(await form.validateAndBuildPayload()).toBeUndefined()
    await flushPromises()
    expect(form.hostInputBindings.error).toEqual(toDangerMessage(form.t('appliance:proxy-host-invalid')))
  })

  it('builds no payload with an out of range port, and reports it', async () => {
    const form = mountProxyForm()
    await fillForm(form, { port: 70000 })

    expect(await form.validateAndBuildPayload()).toBeUndefined()
    await flushPromises()
    expect(form.portInputBindings.error).toEqual(
      toDangerMessage(form.t('form:warning:out-of-range', { min: MIN_PORT, max: MAX_PORT }))
    )
  })

  it('builds no payload with a username but no password, and reports it', async () => {
    const form = mountProxyForm(PROXY)
    await fillForm(form, { username: 'admin' })

    expect(await form.validateAndBuildPayload()).toBeUndefined()
    await flushPromises()
    expect(form.passwordInputBindings.error).toEqual(toDangerMessage(form.t('appliance:proxy-password-required')))
  })
})

describe('password', () => {
  it('is required only with a username', async () => {
    const form = mountProxyForm()
    expect(form.passwordInputBindings.required).toBe(false)

    await fillForm(form, { username: 'admin' })

    expect(form.passwordInputBindings.required).toBe(true)
  })
})
