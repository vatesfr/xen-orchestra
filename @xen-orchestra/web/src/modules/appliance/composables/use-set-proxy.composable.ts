import { useXoaProxySetJob } from '@/modules/appliance/jobs/xoa-proxy-set.job.ts'
import { useXoaProxy } from '@/modules/appliance/remote-resources/use-xoa-proxy.ts'
import type { XoaProxyPayload } from '@/modules/appliance/types/xoa-proxy.type.ts'
import { useOverlay } from '@core/packages/overlay/use-overlay.ts'
import { ref } from 'vue'

export function useSetProxy() {
  const { reloadProxy } = useXoaProxy()

  const payload = ref<XoaProxyPayload>()

  const { run, isRunning: isSettingProxy } = useXoaProxySetJob(payload)

  async function setProxy(newPayload: XoaProxyPayload) {
    payload.value = newPayload

    try {
      await run()
    } catch (error) {
      console.error('Error when setting the proxy', error)
      return
    }

    await reloadProxy()
  }

  const { open } = useOverlay({
    component: () => import('@/modules/appliance/components/drawer/SetProxyDrawer.vue'),
    events: {
      onConfirm: (newPayload: XoaProxyPayload) => {
        void setProxy(newPayload)
      },
      onCancel: true,
    },
  })

  function openSetProxyDrawer() {
    return open()
  }

  return {
    openSetProxyDrawer,
    isSettingProxy,
  }
}
