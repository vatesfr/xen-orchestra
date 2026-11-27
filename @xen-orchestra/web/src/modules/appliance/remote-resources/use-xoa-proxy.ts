import type { XoaProxy, XoaProxyResponse } from '@/modules/appliance/types/xoa-proxy.type.ts'
import { BASE_URL } from '@/shared/utils/fetch.util.ts'
import { defineRemoteResource } from '@core/packages/remote-resource/define-remote-resource.ts'
import { computed } from 'vue'

function parseProxyUrl(url: string | undefined): XoaProxy | undefined {
  if (url === undefined) {
    return undefined
  }

  const parsedUrl = new URL(url)

  const proxy: XoaProxy = {
    protocol: parsedUrl.protocol,
    host: parsedUrl.hostname,
  }

  if (parsedUrl.port !== '') {
    proxy.port = Number(parsedUrl.port)
  }

  if (parsedUrl.username !== '') {
    proxy.username = decodeURIComponent(parsedUrl.username)
  }

  return proxy
}

export const useXoaProxy = defineRemoteResource({
  url: `${BASE_URL}/plugins/xoa/proxy`,
  cacheExpirationMs: false,
  pollingIntervalMs: false,
  initialData: () => undefined as XoaProxyResponse | undefined,
  state: (data, context) => {
    const proxy = computed(() => parseProxyUrl(data.value?.url))

    return {
      proxy,
      isProxyReady: context.isReady,
      reloadProxy: context.forceReload,
    }
  },
})
