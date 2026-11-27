import { useXoaProxySetJob } from '@/modules/appliance/jobs/xoa-proxy-set.job.ts'
import { useXoaProxy } from '@/modules/appliance/remote-resources/use-xoa-proxy.ts'
import type { XoaProxy, XoaProxyPayload } from '@/modules/appliance/types/xoa-proxy.type.ts'
import { useOverlay } from '@core/packages/overlay/use-overlay.ts'
import { toComputed } from '@core/utils/to-computed.util.ts'
import { reactiveComputed } from '@vueuse/core'
import { type MaybeRefOrGetter, ref } from 'vue'

export function useEditProxy(rawProxy: MaybeRefOrGetter<XoaProxy>) {
  const proxy = toComputed(rawProxy)

  const { reloadProxy } = useXoaProxy()

  const payload = ref<XoaProxyPayload>()

  const { run, isRunning: isEditingProxy } = useXoaProxySetJob(payload)

  async function editProxy(newPayload: XoaProxyPayload) {
    payload.value = newPayload

    try {
      await run()
    } catch (error) {
      console.error('Error when editing the proxy', error)
      return
    }

    await reloadProxy()
  }

  const { open } = useOverlay({
    component: () => import('@/modules/appliance/components/drawer/EditProxyDrawer.vue'),
    events: {
      onConfirm: (newPayload: XoaProxyPayload) => {
        void editProxy(newPayload)
      },
      onCancel: true,
    },
  })

  const props = reactiveComputed(() => ({
    proxy: proxy.value,
  }))

  function openEditProxyDrawer() {
    return open({ props })
  }

  return {
    openEditProxyDrawer,
    isEditingProxy,
  }
}
