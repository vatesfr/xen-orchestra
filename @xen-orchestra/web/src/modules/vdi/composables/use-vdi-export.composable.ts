import { useXoVdiExportJob } from '@/modules/vdi/jobs/xo-vdi-export.job.ts'
import type { FrontXoVdi } from '@/modules/vdi/remote-resources/use-xo-vdi-collection.ts'
import type { VdiExportFormat } from '@core/types/vdi.type.ts'
import { useOverlay } from '@core/packages/overlay/use-overlay.ts'
import { toComputed } from '@core/utils/to-computed.util.ts'
import { SUPPORTED_VDI_EXPORT_FORMAT } from '@vates/types'
import { type MaybeRefOrGetter, ref } from 'vue'

const EXPORT_FORMATS: VdiExportFormat[] = [
  SUPPORTED_VDI_EXPORT_FORMAT.vhd,
  SUPPORTED_VDI_EXPORT_FORMAT.raw,
  SUPPORTED_VDI_EXPORT_FORMAT.vmdk,
]

export function useVdiExport(rawVdi: MaybeRefOrGetter<FrontXoVdi>) {
  const vdi = toComputed(rawVdi)
  const selectedFormat = ref<VdiExportFormat>(SUPPORTED_VDI_EXPORT_FORMAT.vhd)

  const { run, isRunning: isExportingVdi, isRestricted: isExportVdiRestricted } = useXoVdiExportJob(vdi, selectedFormat)

  const { open } = useOverlay({
    component: () => import('@core/components/vdi-export-drawer/VtsVdiExportDrawer.vue'),
    events: {
      onConfirm: format => {
        selectedFormat.value = format
        run({ detached: true })
      },
      onCancel: true,
    },
  })

  const exportVdi = () => open({ props: { formats: EXPORT_FORMATS } })

  return { exportVdi, isExportingVdi, isExportVdiRestricted }
}
