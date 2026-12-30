import { useSupportBundleExportJob } from '@/modules/appliance/jobs/support-bundle-export.job.ts'
import type { SupportBundlePayload } from '@/modules/appliance/types/support-bundle.type.ts'
import { useApiErrorMessage } from '@/shared/composables/api-error-message.composable.ts'
import { KEEP_OVERLAY_OPEN } from '@core/packages/overlay/symbols.ts'
import { useOverlay } from '@core/packages/overlay/use-overlay.ts'
import { reactiveComputed } from '@vueuse/core'
import { ref } from 'vue'

export function useExportSupportBundle() {
  const { getErrorMessage } = useApiErrorMessage()

  const payload = ref<SupportBundlePayload>()

  const errorMessage = ref<string>()

  const { run, isRunning: isExportingSupportBundle } = useSupportBundleExportJob(payload)

  const { open } = useOverlay({
    component: () => import('@/modules/appliance/components/drawer/ExportSupportBundleDrawer.vue'),
    events: {
      onConfirm: async (newPayload: SupportBundlePayload) => {
        payload.value = newPayload
        errorMessage.value = undefined

        try {
          await run()
        } catch (error) {
          console.error('Error when exporting the support bundle', error)
          errorMessage.value = getErrorMessage(error)
          return KEEP_OVERLAY_OPEN
        }
      },
      onCancel: true,
    },
  })

  const props = reactiveComputed(() => ({ errorMessage: errorMessage.value }))

  function openExportSupportBundleDrawer() {
    errorMessage.value = undefined

    return open({ props })
  }

  return {
    openExportSupportBundleDrawer,
    isExportingSupportBundle,
  }
}
