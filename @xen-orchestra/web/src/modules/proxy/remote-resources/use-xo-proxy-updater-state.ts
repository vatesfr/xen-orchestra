import { BASE_URL } from '@/shared/utils/fetch.util.ts'
import { defineRemoteResource } from '@core/packages/remote-resource/define-remote-resource.ts'

export type XoProxyUpdaterState = {
  level: string
  message: string
  state: string
}

// xo-server caches a successful result for 60 seconds per proxy
export const useXoProxyUpdaterState = defineRemoteResource({
  url: (proxyId: string | undefined) =>
    proxyId !== undefined ? `${BASE_URL}/proxies/${proxyId}/appliance_updater_state` : '',
  initialData: () => undefined as XoProxyUpdaterState | undefined,
  state: (updaterState, context) => ({
    proxyUpdaterState: updaterState,
    isProxyUpdaterStateReady: context.isReady,
    hasProxyUpdaterStateError: context.hasError,
  }),
})
