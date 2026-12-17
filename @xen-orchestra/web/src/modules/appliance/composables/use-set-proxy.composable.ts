import { useXoaProxySetJob } from '@/modules/appliance/jobs/xoa-proxy-set.job.ts'
import { useXoaPackages } from '@/modules/appliance/remote-resources/use-xoa-packages.ts'
import { useXoaProxy } from '@/modules/appliance/remote-resources/use-xoa-proxy.ts'
import type { XoaProxyPayload } from '@/modules/appliance/types/xoa-proxy.type.ts'
import { KEEP_OVERLAY_OPEN } from '@core/packages/overlay/symbols.ts'
import { useOverlay } from '@core/packages/overlay/use-overlay.ts'
import { ref } from 'vue'

export function useSetProxy() {
  const { reloadProxy } = useXoaProxy()

  const { checkUpdates } = useXoaPackages()

  const payload = ref<XoaProxyPayload>()

  const { run, isRunning: isSettingProxy } = useXoaProxySetJob(payload)

  const { open } = useOverlay({
    component: () => import('@/modules/appliance/components/drawer/SetProxyDrawer.vue'),
    events: {
      onConfirm: async (newPayload: XoaProxyPayload) => {
        payload.value = newPayload

        try {
          await run()
        } catch (error) {
          console.error('Error when setting the proxy', error)
          return KEEP_OVERLAY_OPEN
        }

        await reloadProxy()

        void checkUpdates()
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
