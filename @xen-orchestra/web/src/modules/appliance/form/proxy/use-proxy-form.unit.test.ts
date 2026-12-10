import { useProxyForm } from '@/modules/appliance/form/proxy/use-proxy-form.ts'
import type { XoaProxy } from '@/modules/appliance/types/xoa-proxy.type.ts'
import { dangerMessage } from '@/test/form-messages.ts'
import { mountComposableWithI18n } from '@/test/mount-composable.ts'
import { flushPromises } from '@vue/test-utils'
import { nextTick } from 'vue'

const PROXY: XoaProxy = { protocol: 'http:', host: 'proxy.example.org', port: 3128, username: 'admin' }

function mountProxyForm(proxy?: XoaProxy) {
  return mountComposableWithI18n(() => useProxyForm(proxy))
}

type ProxyForm = ReturnType<typeof mountProxyForm>

async function fillForm(
  form: ProxyForm,
  { host = 'proxy.example.org', port = '3128', username = '', password = '' } = {}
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
    expect(form.portInputBindings.modelValue).toBe('')
    expect(form.usernameInputBindings.modelValue).toBe('')
    expect(form.passwordInputBindings.modelValue).toBe('')
  })

  it('is filled with the proxy, without its password', () => {
    const form = mountProxyForm(PROXY)

    expect(form.hostInputBindings.modelValue).toBe('proxy.example.org')
    expect(form.portInputBindings.modelValue).toBe('3128')
    expect(form.usernameInputBindings.modelValue).toBe('admin')
    expect(form.passwordInputBindings.modelValue).toBe('')
  })

  it('leaves the port empty when the proxy has none', () => {
    const form = mountProxyForm({ protocol: 'http:', host: 'proxy.example.org' })

    expect(form.portInputBindings.modelValue).toBe('')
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
    expect(form.hostInputBindings.error).toEqual(dangerMessage(form.t('appliance:proxy-host-required')))
    expect(form.portInputBindings.error).toEqual(dangerMessage(form.t('appliance:proxy-port-invalid')))
  })

  it('builds no payload with an invalid port, and reports it', async () => {
    const form = mountProxyForm()
    await fillForm(form, { port: 'not-a-port' })

    expect(await form.validateAndBuildPayload()).toBeUndefined()
    await flushPromises()
    expect(form.portInputBindings.error).toEqual(dangerMessage(form.t('appliance:proxy-port-invalid')))
  })

  it('builds no payload with a username but no password, and reports it', async () => {
    const form = mountProxyForm(PROXY)
    await fillForm(form, { username: 'admin' })

    expect(await form.validateAndBuildPayload()).toBeUndefined()
    await flushPromises()
    expect(form.passwordInputBindings.error).toEqual(dangerMessage(form.t('appliance:proxy-password-required')))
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
