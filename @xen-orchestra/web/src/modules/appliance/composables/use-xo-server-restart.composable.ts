import { useXoaRestartXoServerJob } from '@/modules/appliance/jobs/xoa-restart-xo-server.job.ts'
import { useOverlay } from '@core/packages/overlay/use-overlay.ts'
import { useSseStore } from '@core/packages/remote-resource/sse.store.ts'

export function useXoServerRestart() {
  const { run, isRunning: isRestartingXoServer } = useXoaRestartXoServerJob()

  const { setErrorSse } = useSseStore()

  function showReloadBanner() {
    setErrorSse(new Error('xo-server restarted'))
  }

  const { open: openXoServerRestartModal } = useOverlay({
    component: () => import('@/modules/appliance/components/modal/XoServerRestartModal.vue'),
    events: {
      onConfirm: () => run({ detached: true, onSuccess: () => showReloadBanner() }),
      onCancel: true,
    },
  })

  return { openXoServerRestartModal, isRestartingXoServer }
}
