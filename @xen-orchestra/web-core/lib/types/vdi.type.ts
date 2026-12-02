import type { SUPPORTED_VDI_EXPORT_FORMAT } from '@vates/types'

export type VdiExportFormat = Exclude<SUPPORTED_VDI_EXPORT_FORMAT, 'qcow2'>
