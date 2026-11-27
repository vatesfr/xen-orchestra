import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { BASE_URL } from '@/shared/utils/fetch.util.ts'
import { defineRemoteResource } from '@core/packages/remote-resource/define-remote-resource.ts'
import { computed } from 'vue'

// `id` is the UUID of the VM running this XOA, absent when it cannot be read from the XenStore
export const useXoaAppliance = defineRemoteResource({
  url: `${BASE_URL}/appliance`,
  cacheExpirationMs: false,
  pollingIntervalMs: false,
  initialData: () => undefined as { id?: FrontXoVm['id'] } | undefined,
  state: data => {
    const xoaVmId = computed(() => data.value?.id)

    return {
      xoaVmId,
    }
  },
})
