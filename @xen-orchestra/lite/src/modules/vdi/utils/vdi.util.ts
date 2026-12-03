import type { XenApiVbd, XenApiVdi } from '@/libs/xen-api/xen-api.types.ts'
import { type IconName, objectIcon } from '@core/icons'
import { createMapper } from '@core/packages/mapper'
import { CONNECTION_STATUS } from '@core/types/connection.ts'
import { getConnectionStatus } from '@core/utils/connection.util.ts'

export const getVdiIconFromStatus = createMapper<ReturnType<typeof getConnectionStatus>, IconName>(
  {
    [CONNECTION_STATUS.CONNECTED]: objectIcon('vdi', 'attached'),
    [CONNECTION_STATUS.PARTIALLY_CONNECTED]: objectIcon('vdi', 'warning'),
    [CONNECTION_STATUS.DISCONNECTED]: objectIcon('vdi', 'detached'),
  },
  CONNECTION_STATUS.DISCONNECTED
)

export function getVdiIcon(vbds: XenApiVbd[]): IconName {
  return getVdiIconFromStatus(getConnectionStatus(vbds.map(vbd => vbd.currently_attached)))
}

export function getVbdsForVdi(
  vdi: XenApiVdi,
  getVbdByOpaqueRef: (ref: XenApiVbd['$ref']) => XenApiVbd | undefined
): XenApiVbd[] {
  return vdi.VBDs.map(ref => getVbdByOpaqueRef(ref)).filter((vbd): vbd is XenApiVbd => vbd !== undefined)
}

export function getVdiFormat(format: string | undefined): string {
  return format !== undefined ? format.toUpperCase() : 'VHD'
}
