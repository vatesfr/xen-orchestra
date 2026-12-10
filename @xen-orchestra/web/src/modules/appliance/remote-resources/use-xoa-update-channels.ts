import { BASE_URL } from '@/shared/utils/fetch.util.ts'
import { defineRemoteResource } from '@core/packages/remote-resource/define-remote-resource.ts'
import { computed } from 'vue'

export const useXoaUpdateChannels = defineRemoteResource({
  url: `${BASE_URL}/plugins/xoa/updates/channels`,
  cacheExpirationMs: false,
  pollingIntervalMs: false,
  initialData: () => undefined as { channels: string[] } | undefined,
  state: (data, context) => {
    const channels = computed(() => {
      if (data.value === undefined) {
        return []
      }

      return [...data.value.channels].sort()
    })

    return {
      channels,
      areChannelsReady: context.isReady,
    }
  },
})
