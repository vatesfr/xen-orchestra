import { Disk, RandomAccessDisk, type DiskBlock } from './Disk.mjs'

export class DiskChain extends RandomAccessDisk {
  #disks: Array<RandomAccessDisk> = []

  constructor({ disks }: { disks: Array<RandomAccessDisk> }) {
    super()
    this.#disks = disks
  }
  getVirtualSize(): number {
    return this.#disks[this.#disks.length - 1].getVirtualSize()
  }
  getBlockSize(): number {
    return this.#disks[0].getBlockSize()
  }

  /**
   * the main difference with the base disk block method
   * is that if any of the disk has this block it return true
   *
   */
  hasBlock(index: number): boolean {
    for (let i = this.#disks.length - 1; i >= 0; i--) {
      if (this.#disks[i].hasBlock(index)) {
        return true
      }
    }
    return false
  }

  /**
   * Read in the last disk first an only go back if the block is not present
   * @param index
   * @returns
   */
  readBlock(index: number): Promise<DiskBlock> {
    for (let i = this.#disks.length - 1; i >= 0; i--) {
      if (this.#disks[i].hasBlock(index)) {
        return this.#disks[i].readBlock(index)
      }
    }
    throw new Error(`Block ${index} not found in chain `)
  }

  async init(): Promise<void> {
    await Promise.all(this.#disks.map(disk => disk.init()))
  }
  async close(): Promise<void> {
    await Promise.all(this.#disks.map(disk => disk.close()))
  }

  /**
   * In ascending order: a QCOW2 can only be generated from a sorted disk.
   *
   * The indexes are not merged through a Set, it can't have more than 2^24 elements (1TiB with blocks of 64KiB)
   */
  getBlockIndexes(): Array<number> {
    const nbBlocks = Math.ceil(this.getVirtualSize() / this.getBlockSize())
    const indexes: Array<number> = []
    for (let index = 0; index < nbBlocks; index++) {
      if (this.hasBlock(index)) {
        indexes.push(index)
      }
    }
    return indexes
  }

  isDifferencing(): boolean {
    return this.#disks[0].isDifferencing()
  }
  static async openFromChild(child: RandomAccessDisk): Promise<RandomAccessDisk> {
    let disk = child
    const disks = [disk]
    while (disk.isDifferencing()) {
      disk = (await disk.openParent()) as RandomAccessDisk
      disks.unshift(disk)
      // @todo handle until
    }
    return new DiskChain({ disks })
  }
}
