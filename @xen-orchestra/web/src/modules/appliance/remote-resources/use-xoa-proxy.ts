import type { XoaProxyResponse } from '@/modules/appliance/types/xoa-proxy.type.ts'
import { parseProxyUrlSafely } from '@/modules/appliance/utils/xoa-proxy-url.util.ts'
import { BASE_URL } from '@/shared/utils/fetch.util.ts'
import { defineRemoteResource } from '@core/packages/remote-resource/define-remote-resource.ts'
import { computed } from 'vue'

export const useXoaProxy = defineRemoteResource({
  url: `${BASE_URL}/plugins/xoa/proxy`,
  cacheExpirationMs: false,
  pollingIntervalMs: false,
  initialData: () => undefined as XoaProxyResponse | undefined,
  onDataReceived: async (data, receivedData) => {
    data.value = receivedData
  },
  state: (data, context) => {
    const proxy = computed(() => {
      const url = data.value?.url

      if (url === undefined) {
        return undefined
      }

      return parseProxyUrlSafely(url)
    })

    return {
      proxy,
      isProxyReady: context.isReady,
      hasProxyError: context.hasError,
      reloadProxy: context.forceReload,
    }
  },
})
