import type { FrontXoHost } from '@/modules/host/remote-resources/use-xo-host-collection.ts'
import type { FrontXoPool } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import { SR_ACCESS_MODE, type SrAccessMode } from '@core/types/storage-repository.type.ts'
import type { XoSr } from '@vates/types'

export type NewSrAccessMode = Exclude<SrAccessMode, typeof SR_ACCESS_MODE.MIXED>

export const SR_CONTENT_GROUP = { VDI: 'vdi', ISO: 'iso' } as const

export type SrContentGroup = (typeof SR_CONTENT_GROUP)[keyof typeof SR_CONTENT_GROUP]

/** The types offered by the create form, not XAPI SR types: `local` and `smbiso` both create an `iso` SR. Extend when adding SR types */
export type NewSrType = 'ext' | 'hba' | 'iscsi' | 'local' | 'lvm' | 'nfs' | 'nfsiso' | 'smb' | 'smbiso' | 'zfs'

export const SR_PREFERRED_IMAGE_FORMATS = ['vhd', 'vhd, qcow2', 'qcow2, vhd', 'qcow2'] as const

export type SrPreferredImageFormats = (typeof SR_PREFERRED_IMAGE_FORMATS)[number]

export type SupportedSrType = Extract<
  XoSr['SR_type'],
  'lvm' | 'ext' | 'smb' | 'iso' | 'nfs' | 'lvmoiscsi' | 'lvmohba' | 'zfs'
>

export const NFS_VERSIONS = ['4', '4.1'] as const

export type NfsVersion = (typeof NFS_VERSIONS)[number]

export type NfsExport = { path: string; acl: string }

export type IscsiIqn = { iqn: string; ip: string }

export type IscsiLun = { id: string; vendor: string; serial: string; size?: string; scsiId: string }

export type HbaDevice = {
  hba: string
  id: string
  lun: number
  path: string
  scsiId: string
  serial: string
  size: number
  vendor: string
}

export type ZfsPools = Record<string, { mountpoint: string }>

export type NewSrFormData = {
  poolId: FrontXoPool['id'] | undefined
  hostId: FrontXoHost['id'] | undefined
  accessMode: NewSrAccessMode
  type: NewSrType | undefined
  name: string
  description: string
  device: string
  server: string
  path: string
  username: string
  password: string
  useAuth: boolean
  preferredImageFormats: '' | SrPreferredImageFormats
  nfsVersion: '' | NfsVersion
  nfsOptions: string
  serverPath: string
  subdirectory: string
  port: string
  iqn: IscsiIqn | undefined
  scsiId: string
  zfsLocation: string
}

type NewSrInputBase = { hostId: FrontXoHost['id']; name: string; description: string }

export type NfsInput = { server: string; serverPath: string; nfsVersion?: NfsVersion; nfsOptions?: string }

export type NewSrInput =
  | (NewSrInputBase & { type: 'lvm' | 'ext'; device: string; preferredImageFormats?: SrPreferredImageFormats })
  | (NewSrInputBase & {
      type: 'smb'
      server: string
      username?: string
      password?: string
      preferredImageFormats?: SrPreferredImageFormats
    })
  | (NewSrInputBase & { type: 'smbiso'; server: string; username?: string; password?: string })
  | (NewSrInputBase & { type: 'local'; path: string })
  | (NewSrInputBase & NfsInput & { type: 'nfs'; preferredImageFormats?: SrPreferredImageFormats })
  | (NewSrInputBase & NfsInput & { type: 'nfsiso' })
  | (NewSrInputBase & {
      type: 'iscsi'
      iqn: IscsiIqn
      scsiId: string
      port?: number
      username?: string
      password?: string
      preferredImageFormats?: SrPreferredImageFormats
    })
  | (NewSrInputBase & { type: 'hba'; scsiId: string; preferredImageFormats?: SrPreferredImageFormats })
  | (NewSrInputBase & { type: 'zfs'; location: string; preferredImageFormats?: SrPreferredImageFormats })
