import { DiskLargerBlock, type RandomAccessDisk } from '@xen-orchestra/disk-transform'

/**
 * Exposes a disk with bigger blocks, of a multiple of its block size
 *
 * The disk must not be differencing (`DiskLargerBlock` would look for the missing parts of a block in a
 * parent with the same block size), unless the result is only used to list the blocks (`hasBlock`,
 * `getBlockIndexes`).
 *
 * Smaller blocks are not handled here: a VHDX file is opened with `maxBlockSize`, which only reads the
 * needed part of its blocks.
 */
export function toBlockSize(disk: RandomAccessDisk, blockSize: number): RandomAccessDisk {
  const diskBlockSize = disk.getBlockSize()
  if (diskBlockSize === blockSize) {
    return disk
  }
  if (diskBlockSize > blockSize) {
    throw new RangeError(
      `can't split blocks of ${diskBlockSize} bytes into blocks of ${blockSize} bytes: open the VHDX file with maxBlockSize`
    )
  }
  return new DiskLargerBlock(disk, blockSize)
}
