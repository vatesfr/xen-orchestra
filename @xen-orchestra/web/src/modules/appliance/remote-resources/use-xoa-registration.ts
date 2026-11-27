import { BASE_URL } from '@/shared/utils/fetch.util.ts'
import { defineRemoteResource } from '@core/packages/remote-resource/define-remote-resource.ts'
import { computed } from 'vue'

type XoaRegistration = {
  registered: boolean
  email?: string
}

export const useXoaRegistration = defineRemoteResource({
  url: `${BASE_URL}/plugins/xoa/registration`,
  cacheExpirationMs: false,
  pollingIntervalMs: false,
  initialData: () => undefined as XoaRegistration | undefined,
  state: (data, context) => {
    const isRegistered = computed(() => {
      if (data.value === undefined) {
        return undefined
      }

      return data.value.registered
    })

    const registrationEmail = computed(() => data.value?.email)

    return {
      isRegistered,
      registrationEmail,
      reloadRegistration: context.forceReload,
    }
  },
})
