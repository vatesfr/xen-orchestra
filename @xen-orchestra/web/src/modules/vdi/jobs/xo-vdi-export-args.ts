import type { VdiExportFormat } from '@core/types/vdi.type.ts'
import { defineJobArg } from '@core/packages/job'

export const xoVdiExportFormatArg = defineJobArg<VdiExportFormat>({
  identify: false,
  toArray: false,
})
