import type { XenApiVdi } from '@/libs/xen-api/xen-api.types.ts'
import { useXenApiStore } from '@/stores/xen-api.store.ts'
import type { VdiExportFormat } from '@core/types/vdi.type.ts'
import { useOverlay } from '@core/packages/overlay/use-overlay.ts'
import { downloadFile } from '@core/utils/download-file.utils.ts'
import { toComputed } from '@core/utils/to-computed.util.ts'
import { SUPPORTED_VDI_EXPORT_FORMAT } from '@vates/types/common'
import type { MaybeRefOrGetter } from 'vue'

// XAPI's /export_raw_vdi/ can't produce VMDK: XO6 converts it server-side
const EXPORT_FORMATS: VdiExportFormat[] = [SUPPORTED_VDI_EXPORT_FORMAT.vhd, SUPPORTED_VDI_EXPORT_FORMAT.raw]

export function useVdiExport(rawVdi: MaybeRefOrGetter<XenApiVdi>) {
  const vdi = toComputed(rawVdi)
  const xapi = useXenApiStore().getXapi()

  const { open } = useOverlay({
    component: () => import('@core/components/vdi-export-drawer/VtsVdiExportDrawer.vue'),
    events: {
      onConfirm: (format: VdiExportFormat) =>
        downloadFile(xapi.vdi.getExportUrl(vdi.value.$ref, format), `${vdi.value.name_label}.${format}`),
      onCancel: true,
    },
  })

  const exportVdi = () => open({ props: { formats: EXPORT_FORMATS } })

  return { exportVdi }
}
