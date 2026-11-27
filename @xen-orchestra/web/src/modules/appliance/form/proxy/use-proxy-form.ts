import type { XoaProxy, XoaProxyPayload } from '@/modules/appliance/types/xoa-proxy.type.ts'
import { port, required, requiredIf, withMessage } from '@core/packages/form-validation'
import { useValidatedForm } from '@core/packages/validated-form'
import { reactive } from 'vue'
import { useI18n } from 'vue-i18n'

export type ProxyFormData = {
  host: string
  port: string
  username: string
  password: string
}

const DEFAULT_PROXY_PROTOCOL = 'http:'

function getInitialFormData(proxy: XoaProxy | undefined): ProxyFormData {
  if (proxy === undefined) {
    return { host: '', port: '', username: '', password: '' }
  }

  let initialPort = ''

  if (proxy.port !== undefined) {
    initialPort = String(proxy.port)
  }

  return {
    host: proxy.host,
    port: initialPort,
    username: proxy.username ?? '',
    password: '',
  }
}

function getProxyProtocol(proxy: XoaProxy | undefined): string {
  if (proxy === undefined) {
    return DEFAULT_PROXY_PROTOCOL
  }

  return proxy.protocol
}

export function useProxyForm(proxy?: XoaProxy) {
  const { t } = useI18n()

  const formData = reactive<ProxyFormData>(getInitialFormData(proxy))

  const protocol = getProxyProtocol(proxy)

  const isPasswordRequired = () => formData.username !== ''

  const { useField, validate } = useValidatedForm(formData, {
    errors: {
      onSubmit: () => ({
        host: { required: withMessage(required, () => t('appliance:proxy-host-required')) },
        port: {
          required: withMessage(required, () => t('appliance:proxy-port-invalid')),
          port: withMessage(port, () => t('appliance:proxy-port-invalid')),
        },
        password: {
          requiredIf: withMessage(requiredIf(isPasswordRequired), () => t('appliance:proxy-password-required')),
        },
      }),
    },
  })

  function buildPayload(): XoaProxyPayload {
    const payload: XoaProxyPayload = {
      protocol,
      host: formData.host,
      port: Number(formData.port),
    }

    if (formData.username !== '') {
      payload.username = formData.username
    }

    if (formData.password !== '') {
      payload.password = formData.password
    }

    return payload
  }

  async function validateAndBuildPayload(): Promise<XoaProxyPayload | undefined> {
    const valid = await validate()

    if (!valid) {
      return undefined
    }

    return buildPayload()
  }

  return {
    hostInputBindings: useField('host', () => ({
      label: t('host'),
      placeholder: 'proxy.example.com',
      required: true,
    })),
    portInputBindings: useField('port', () => ({
      label: t('port'),
      placeholder: '3128',
      required: true,
    })),
    usernameInputBindings: useField('username', () => ({
      label: t('username'),
      info: t('appliance:proxy-credentials-info'),
    })),
    passwordInputBindings: useField('password', () => ({
      label: t('password'),
      required: isPasswordRequired(),
    })),
    validateAndBuildPayload,
  }
}
