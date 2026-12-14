import { BASE_URL } from '@/shared/utils/fetch.util.ts'
import { defineRemoteResource } from '@core/packages/remote-resource/define-remote-resource.ts'

// the route answers 200 when the proxy is reachable, and 502 when it is not
// no polling: checked once, then on "Check again", as XO 5 checks the health only on demand
export const useXoProxyHealth = defineRemoteResource({
  pollingIntervalMs: false,
  url: (proxyId: string | undefined) => (proxyId !== undefined ? `${BASE_URL}/proxies/${proxyId}/health` : ''),
  initialData: () => undefined as { success: true } | undefined,
  state: (health, context) => ({
    isProxyHealthReady: context.isReady,
    hasProxyHealthError: context.hasError,
    isProxyHealthFetching: context.isFetching,
    reloadProxyHealth: context.forceReload,
  }),
})
