import type XenApi from '@/libs/xen-api/xen-api.ts'
import type { XenApiSr, XenApiVdi } from '@/libs/xen-api/xen-api.types.ts'
import type { MaybeArray } from '@core/types/utility.type.ts'
import type { VdiExportFormat } from '@core/types/vdi.type.ts'
import { toArray } from '@core/utils/to-array.utils.ts'
import { VDI_TYPE } from '@vates/types/common'

export function createVdiOperations(xenApi: XenApi) {
  type VdiRefs = MaybeArray<XenApiVdi['$ref']>

  type VdiRef = XenApiVdi['$ref']

  type SrRef = XenApiSr['$ref']

  type VdiCreateParams = {
    name_label: string
    name_description: string
    SR: SrRef
    virtual_size: number
    type?: VDI_TYPE
    sharable?: boolean
    read_only?: boolean
    other_config?: Record<string, any>
    tags?: string[]
  }

  return {
    create: ({
      name_label,
      name_description,
      SR,
      virtual_size,
      type = VDI_TYPE.USER,
      sharable = false,
      read_only = false,
      other_config = {},
      tags,
    }: VdiCreateParams) => {
      const vdiRecord = {
        name_label,
        name_description,
        SR,
        virtual_size,
        type,
        sharable,
        read_only,
        other_config,
        tags,
      }
      return xenApi.call<VdiRef>('VDI.create', [vdiRecord])
    },

    getExportUrl: (vdiRef: VdiRef, format: VdiExportFormat) => {
      const url = new URL(xenApi.hostUrl)
      url.pathname = '/export_raw_vdi/'
      url.search = new URLSearchParams({ session_id: xenApi.sessionId!, vdi: vdiRef, format }).toString()

      return url.href
    },

    delete: (vdiRefs: VdiRefs) => Promise.all(toArray(vdiRefs).map(vdiRef => xenApi.call('VDI.destroy', [vdiRef]))),

    setNameDescription: (vdiRefs: VdiRefs, nameDescription: string) =>
      Promise.all(toArray(vdiRefs).map(vdiRef => xenApi.call('VDI.set_name_description', [vdiRef, nameDescription]))),

    setNameLabel: (vdiRefs: VdiRefs, nameLabel: string) =>
      Promise.all(toArray(vdiRefs).map(vdiRef => xenApi.call('VDI.set_name_label', [vdiRef, nameLabel]))),

    poolMigrate: (vdiRefs: VdiRefs, srRef: SrRef) =>
      Promise.all(toArray(vdiRefs).map(vdiRef => xenApi.call('VDI.pool_migrate', [vdiRef, srRef, {}]))),

    disableCbt: (vdiRefs: VdiRefs) =>
      Promise.all(toArray(vdiRefs).map(vdiRef => xenApi.call('VDI.disable_cbt', [vdiRef]))),

    copy: (vdiRefs: VdiRefs, srRef: SrRef) =>
      Promise.all<VdiRef>(toArray(vdiRefs).map(vdiRef => xenApi.call<VdiRef>('VDI.copy', [vdiRef, srRef]))),
  }
}
