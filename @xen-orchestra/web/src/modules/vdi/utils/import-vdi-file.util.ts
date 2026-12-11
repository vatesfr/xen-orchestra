import { getFileExtension } from '@core/utils/file-name.util.ts'
import { SUPPORTED_VDI_FORMAT } from '@vates/types'

const IMPORT_VDI_FORMAT_BY_EXTENSION = {
  '.raw': SUPPORTED_VDI_FORMAT.raw,
  '.vhd': SUPPORTED_VDI_FORMAT.vhd,
  '.qcow2': SUPPORTED_VDI_FORMAT.qcow2,
} as const

export type ImportVdiFormat = (typeof IMPORT_VDI_FORMAT_BY_EXTENSION)[keyof typeof IMPORT_VDI_FORMAT_BY_EXTENSION]

export const IMPORT_VDI_ACCEPTED_FILE_TYPES = Object.keys(IMPORT_VDI_FORMAT_BY_EXTENSION)

export function getImportVdiFormat(file: File): ImportVdiFormat | undefined {
  const extension = getFileExtension(file.name).toLowerCase()

  return IMPORT_VDI_FORMAT_BY_EXTENSION[extension as keyof typeof IMPORT_VDI_FORMAT_BY_EXTENSION]
}

async function readFirstBytes(file: File, length: number): Promise<ArrayBuffer | undefined> {
  // A picked file can no longer be read once it is moved or deleted on disk
  const bytes = await file
    .slice(0, length)
    .arrayBuffer()
    .catch(() => undefined)

  if (bytes === undefined || bytes.byteLength < length) {
    return undefined
  }

  return bytes
}

const VHD_FOOTER_SIZE = 512
const VHD_COOKIE = 'conectix'
const VHD_DISK_TYPE_OFFSET = 60
const VHD_DISK_TYPE_DYNAMIC = 3
const VHD_DISK_TYPE_DIFFERENCING = 4

// The server reads the VHD footer from the first bytes of the file: only a dynamic or differencing VHD has a
// copy there (a fixed VHD has it at the end only)
export async function isImportableVhd(file: File): Promise<boolean> {
  const footer = await readFirstBytes(file, VHD_FOOTER_SIZE)

  if (footer === undefined) {
    return false
  }

  const cookie = new TextDecoder().decode(new Uint8Array(footer, 0, VHD_COOKIE.length))

  if (cookie !== VHD_COOKIE) {
    return false
  }

  const diskType = new DataView(footer).getUint32(VHD_DISK_TYPE_OFFSET)

  return diskType === VHD_DISK_TYPE_DYNAMIC || diskType === VHD_DISK_TYPE_DIFFERENCING
}

const QCOW2_HEADER_SIZE = 32
const QCOW2_MAGIC = 0x514649fb

// Same check as the server, which needs the first 32 bytes of the header to read the virtual size
export async function isImportableQcow2(file: File): Promise<boolean> {
  const header = await readFirstBytes(file, QCOW2_HEADER_SIZE)

  if (header === undefined) {
    return false
  }

  return new DataView(header).getUint32(0) === QCOW2_MAGIC
}
