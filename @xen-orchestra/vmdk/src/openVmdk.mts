import type { FileAccessor, RandomAccessDisk } from '@xen-orchestra/disk-transform'

import {
  COWD_MAGIC,
  DESCRIPTOR_SIGNATURE,
  MAX_DESCRIPTOR_SIZE,
  SESPARSE_MAGIC,
  SPARSE_HEADER_SIZE,
  SPARSE_MAGIC,
} from './_constants.mjs'
import { parseDescriptor } from './_parseDescriptor.mjs'
import { readBytes } from './_readBytes.mjs'
import { VmdkSparse } from './disk/VmdkSparse.mjs'

/**
 * Fails if the file is not a sparse extent. The extension does not tell anything: every variant is a `.vmdk`.
 */
async function checkFormat(accessor: FileAccessor, path: string): Promise<void> {
  const fd = await accessor.openFile(path)
  try {
    const fileSize = await accessor.getSize(path)
    const start = await readBytes(accessor, fd, {
      fileSize,
      length: Math.min(fileSize, SPARSE_HEADER_SIZE),
      position: 0,
    })

    const signature = start.toString('latin1', 0, DESCRIPTOR_SIGNATURE.length)
    if (signature.toLowerCase() === DESCRIPTOR_SIGNATURE.toLowerCase()) {
      const content = await readBytes(accessor, fd, {
        fileSize,
        length: Math.min(fileSize, MAX_DESCRIPTOR_SIZE),
        position: 0,
      })
      const { createType } = parseDescriptor(content.toString())
      throw new Error(`${path} is a separate descriptor, which is not supported yet, its type is ${createType}`)
    }

    if (start.length === SPARSE_HEADER_SIZE) {
      const magic = start.toString('latin1', 0, 4)
      if (magic === SPARSE_MAGIC) {
        return
      }
      if (magic === COWD_MAGIC) {
        throw new Error(`${path} is a COWD (vmfsSparse) extent, which is not supported yet`)
      }
      if (start.readUInt32LE(0) === SESPARSE_MAGIC) {
        throw new Error(`${path} is a SeSparse extent, which is not supported yet`)
      }
    }
    throw new Error(`${path} is not a VMDK file`)
  } finally {
    await accessor.closeFile(fd)
  }
}

/**
 * Opens a VMDK file as a disk that can be read in any order. The format is detected from the content of the file.
 *
 * A delta is opened alone and only has its own blocks: check `isDifferencing()` before converting the disk.
 *
 * @returns an initialized disk, to be closed by the caller
 */
export async function openVmdk({
  accessor,
  path,
}: {
  readonly accessor: FileAccessor
  readonly path: string
}): Promise<RandomAccessDisk> {
  await checkFormat(accessor, path)
  const disk = new VmdkSparse(accessor, path)
  try {
    await disk.init()
  } catch (error) {
    // the reason of the failure is more useful than a failure to close
    await disk.close().catch(() => {})
    throw error
  }
  return disk
}
