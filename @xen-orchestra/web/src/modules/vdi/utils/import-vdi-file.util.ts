import { getFileExtension } from '@core/utils/file-name.util.ts'
import { SUPPORTED_VDI_FORMAT } from '@vates/types'

const IMPORT_VDI_FORMAT_BY_EXTENSION = {
  '.raw': SUPPORTED_VDI_FORMAT.raw,
  '.vhd': SUPPORTED_VDI_FORMAT.vhd,
} as const

export type ImportVdiFormat = (typeof IMPORT_VDI_FORMAT_BY_EXTENSION)[keyof typeof IMPORT_VDI_FORMAT_BY_EXTENSION]

export const IMPORT_VDI_ACCEPTED_FILE_TYPES = Object.keys(IMPORT_VDI_FORMAT_BY_EXTENSION)

export function getImportVdiFormat(file: File): ImportVdiFormat | undefined {
  const extension = getFileExtension(file.name).toLowerCase()

  return IMPORT_VDI_FORMAT_BY_EXTENSION[extension as keyof typeof IMPORT_VDI_FORMAT_BY_EXTENSION]
}

const VHD_FOOTER_SIZE = 512
const VHD_COOKIE = 'conectix'
const VHD_DISK_TYPE_OFFSET = 60
const VHD_DISK_TYPE_DYNAMIC = 3
const VHD_DISK_TYPE_DIFFERENCING = 4

// The server reads the VHD footer from the first bytes of the file: only a dynamic or differencing VHD has a
// copy there (a fixed VHD has it at the end only)
export async function isImportableVhd(file: File): Promise<boolean> {
  // A picked file can no longer be read once it is moved or deleted on disk
  const footer = await file
    .slice(0, VHD_FOOTER_SIZE)
    .arrayBuffer()
    .catch(() => undefined)

  if (footer === undefined || footer.byteLength < VHD_FOOTER_SIZE) {
    return false
  }

  const cookie = new TextDecoder().decode(footer.slice(0, VHD_COOKIE.length))

  if (cookie !== VHD_COOKIE) {
    return false
  }

  const diskType = new DataView(footer).getUint32(VHD_DISK_TYPE_OFFSET)

  return diskType === VHD_DISK_TYPE_DYNAMIC || diskType === VHD_DISK_TYPE_DIFFERENCING
}
