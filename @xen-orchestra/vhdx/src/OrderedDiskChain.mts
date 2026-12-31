import { DiskChain } from '@xen-orchestra/disk-transform'

/**
 * A `DiskChain` whose blocks are listed, and so generated, in ascending order
 *
 * `DiskChain` lists the blocks of its first disk, then the other blocks of the second one, and so on. The
 * ascending order is required by the qcow2 consumer, and it is the order of the data in a file that has been
 * written sequentially.
 */
export class OrderedDiskChain extends DiskChain {
  getBlockIndexes(): Array<number> {
    return super.getBlockIndexes().sort((a, b) => a - b)
  }
}
