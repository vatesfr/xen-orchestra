import { NegativeDisk, type RandomAccessDisk } from '@xen-orchestra/disk-transform'

import { OrderedDiskChain } from './OrderedDiskChain.mjs'
import { toBlockSize } from './toBlockSize.mjs'
import type { VhdxDisk } from './VhdxDisk.mjs'
import { VhdxError } from './VhdxError.mjs'

/**
 * The differencing disk to transfer on top of a disk that already has the content of the base, the base
 * being the file right below the `newerFileCount` newest files of the chain of `leaf`: the blocks present in
 * these newest files (`leaf` and its `newerFileCount - 1` nearest ancestors), with the merged content of the
 * whole chain. It has no block when nothing has been written in these files.
 *
 * `leaf` must have been opened with `maxBlockSize: blockSize` when the files can have bigger payload blocks.
 *
 * The base is designated by its position in the chain, which the caller knows from the hypervisor. Its
 * DataWriteGuid can neither locate it nor tell that it has not been modified: the `.avhdx` of a checkpoint
 * keeps the DataWriteGuid of its parent, even once a running VM has written into it, and a merge gives to
 * its destination the DataWriteGuid of the merged file (measured on Windows Server 2022).
 *
 * Closing the result closes every file of the chain.
 */
export async function openVhdxDelta(
  leaf: VhdxDisk,
  newerFileCount: number,
  blockSize: number
): Promise<RandomAccessDisk> {
  if (!Number.isInteger(newerFileCount) || newerFileCount < 1) {
    throw new RangeError(`newerFileCount must be an integer of at least 1, got ${newerFileCount}`)
  }
  const newerDisks: RandomAccessDisk[] = []
  let disk = leaf
  for (let i = 0; i < newerFileCount; i++) {
    // only used to list the blocks
    newerDisks.unshift(toBlockSize(disk, blockSize))
    if (!disk.isDifferencing()) {
      throw new VhdxError(
        'VHDX_BASE_NOT_FOUND',
        `${leaf.path}: no base below the ${newerFileCount} newest files, the chain has ${i + 1} files`,
        { path: leaf.path, newerFileCount }
      )
    }
    disk = await disk.openParent()
  }

  const chain = toBlockSize(await leaf.openChain(), blockSize)
  // NegativeDisk lists the blocks of its second argument, and reads them in the first one
  return new NegativeDisk(chain, new OrderedDiskChain({ disks: newerDisks }))
}
