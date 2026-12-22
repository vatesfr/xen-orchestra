import type { FileAccessor } from '@xen-orchestra/disk-transform'

/**
 * Reads exactly the bytes asked for, or fails: depending on the accessor, an incomplete read is either an error or
 * a buffer partly filled with zeros.
 */
export async function readBytes(
  accessor: FileAccessor,
  fd: number,
  { fileSize, length, position }: { readonly fileSize: number; readonly length: number; readonly position: number }
): Promise<Buffer> {
  if (position + length > fileSize) {
    throw new Error(`${length} bytes at ${position} are past the end of the file (${fileSize} bytes)`)
  }
  const buffer = Buffer.alloc(length)
  const { bytesRead } = await accessor.read(fd, buffer, position)
  if (bytesRead !== length) {
    throw new Error(`incomplete read at ${position}, expected ${length} bytes, got ${bytesRead}`)
  }
  return buffer
}
