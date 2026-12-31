import { Disk, DiskBlock, RandomAccessDisk } from '@xen-orchestra/disk-transform'

interface Qcow2Header {
  magic: number
  version: number
  backing_file_offset: bigint
  backing_file_size: number
  cluster_bits: number
  size: bigint
  crypt_method: number
  l1_size: number
  l1_table_offset: bigint
  refcount_table_offset: bigint
  refcount_table_clusters: number
  nb_snapshots: number
  snapshots_offset: bigint
  incompatible_features: bigint
  compatible_features: bigint
  autoclear_features: bigint
  refcount_order: number
  header_length: number
}

const QCOW2_MAGIC = 0x514649fb // 'QFI\xfb'
const EXTENDED_L2_FEATURE = 0x10n
const L2_ENTRY_SIZE = 8

// bit 62 of an L2 entry, as seen in its first byte: 16M entries (1TB disk) are checked on init, BigInt would be too slow
const COMPRESSED_FLAG_IN_FIRST_BYTE = 0x40

export abstract class QcowDisk extends RandomAccessDisk {
  #qcowHeader: Qcow2Header | undefined
  #nbClusterPerL2Table: number = 0
  #hasZeroFlag = false
  #l2Tables: Buffer[] = []

  get header(): Qcow2Header {
    if (this.#qcowHeader === undefined) {
      throw new Error('Call Init before reading the header')
    }
    return this.#qcowHeader
  }
  getVirtualSize(): number {
    const size = this.header.size
    if (size >= Number.MAX_SAFE_INTEGER) {
      throw new Error(`virtual size ${size} is too big`)
    }
    return Number(size)
  }
  getBlockSize(): number {
    const clusterSize = 1 << this.header.cluster_bits
    return clusterSize
  }

  isDifferencing(): boolean {
    return this.header.backing_file_offset !== 0n
  }

  /**
   * @returns the offset of the cluster in the file, 0 if it has no data: unallocated, or reading as zeros.
   * Both are the same here, since there is no backing file.
   */
  #getClusterOffset(l2TableBuffer: Buffer, entryOffset: number): number {
    const entry = l2TableBuffer.readBigUInt64BE(entryOffset)
    // a zero cluster can keep an allocated cluster, which contains stale data
    if (this.#hasZeroFlag && (entry & 1n) !== 0n) {
      return 0
    }
    return Number(entry & 0x00ffffffffffe0n)
  }

  #assertNoCompressedCluster(l2TableBuffer: Buffer): void {
    for (let i = 0; i < l2TableBuffer.length; i += L2_ENTRY_SIZE) {
      if ((l2TableBuffer[i] & COMPRESSED_FLAG_IN_FIRST_BYTE) !== 0) {
        throw new Error('qcow2 files with compressed clusters are not supported')
      }
    }
  }

  abstract readBuffer(offset: number, length: number): Promise<Buffer>

  async readBlock(index: number): Promise<DiskBlock> {
    if (this.#nbClusterPerL2Table === 0) {
      throw new Error(`QcowDisk.init() has not been called`)
    }

    const l1Index = Math.floor(index / this.#nbClusterPerL2Table)
    const l2TableBuffer = this.#l2Tables[l1Index]

    // no L2 table for this L1 slot, index region is unallocated
    if (!l2TableBuffer) {
      throw new Error(`Can't read unallocated block, index:${index}`)
    }

    const l2Index = index % this.#nbClusterPerL2Table

    // block index beyond the virtual disk's extent for this L2 table
    if (l2Index * L2_ENTRY_SIZE >= l2TableBuffer.length) {
      throw new Error(`Can't read unallocated block, index:${index}`)
    }

    const offset = this.#getClusterOffset(l2TableBuffer, l2Index * L2_ENTRY_SIZE)

    // block not allocated
    if (offset === 0) {
      throw new Error(`Can't read unallocated block, index:${index}`)
    }

    const data = await this.readBuffer(offset, this.getBlockSize())
    return {
      index,
      data,
    }
  }

  async init(): Promise<void> {
    const buffer = await this.readBuffer(0, 1024)
    this.#qcowHeader = {
      magic: buffer.readUInt32BE(0),
      version: buffer.readUInt32BE(4),
      backing_file_offset: buffer.readBigUInt64BE(8),
      backing_file_size: buffer.readUInt32BE(16),
      cluster_bits: buffer.readUInt32BE(20),
      size: buffer.readBigUInt64BE(24),
      crypt_method: buffer.readUInt32BE(32),
      l1_size: buffer.readUInt32BE(36),
      l1_table_offset: buffer.readBigUInt64BE(40),
      refcount_table_offset: buffer.readBigUInt64BE(48),
      refcount_table_clusters: buffer.readUInt32BE(56),
      nb_snapshots: buffer.readUInt32BE(60),
      snapshots_offset: buffer.readBigUInt64BE(64),
      incompatible_features: buffer.readBigUInt64BE(72),
      compatible_features: buffer.readBigUInt64BE(80),
      autoclear_features: buffer.readBigUInt64BE(88),
      refcount_order: buffer.readUInt32BE(96),
      header_length: buffer.readUInt32BE(100),
    }

    if (this.header.magic !== QCOW2_MAGIC) {
      throw new Error('not a qcow2 file: invalid header magic')
    }
    if (this.isDifferencing()) {
      throw new Error('qcow2 files with a backing file are not supported')
    }

    // the feature fields only exist since version 3
    if (this.header.version === 3 && (this.header.incompatible_features & EXTENDED_L2_FEATURE) !== 0n) {
      throw new Error('qcow2 files with extended L2 entries are not supported')
    }

    if (this.header.l1_table_offset >= Number.MAX_SAFE_INTEGER) {
      throw new Error(`L1 table offset ${this.header.l1_table_offset} is too big`)
    }
    const l1TableBuffer = await this.readBuffer(Number(this.header.l1_table_offset), this.header.l1_size * 8)
    const nbClustersInFile = Math.ceil(this.getVirtualSize() / this.getBlockSize())
    this.#nbClusterPerL2Table = this.getBlockSize() / L2_ENTRY_SIZE

    // bit 0 of an L2 entry is reserved in version 2
    this.#hasZeroFlag = this.header.version === 3

    for (let i = 0; i < l1TableBuffer.length; i += 8) {
      const l2TableIndex = i / 8
      const l2Offset = Number(l1TableBuffer.readBigUInt64BE(i) & 0x00ffffffffffe0n)
      if (l2Offset !== 0) {
        // the last table may be smaller
        const nbClusterInTable = Math.min(
          this.#nbClusterPerL2Table,
          nbClustersInFile - l2TableIndex * this.#nbClusterPerL2Table
        )
        const l2TableBuffer = await this.readBuffer(l2Offset, nbClusterInTable * L2_ENTRY_SIZE)
        this.#assertNoCompressedCluster(l2TableBuffer)
        this.#l2Tables[l2TableIndex] = l2TableBuffer
      }
    }
  }

  getBlockIndexes(): Array<number> {
    const blockIndexes: number[] = []

    this.#l2Tables.forEach((l2TableBuffer, l1Index) => {
      if (l2TableBuffer) {
        for (let i = 0; i < l2TableBuffer.length; i += L2_ENTRY_SIZE) {
          if (this.#getClusterOffset(l2TableBuffer, i) !== 0) {
            blockIndexes.push(l1Index * this.#nbClusterPerL2Table + i / L2_ENTRY_SIZE)
          }
        }
      }
    })

    return blockIndexes
  }

  getBlockIndexesCount(): number {
    // an L2 table doesn't mean all its cluster slots are allocated
    // so we must inspect each entry
    let count = 0
    this.#l2Tables.forEach(l2TableBuffer => {
      if (l2TableBuffer) {
        for (let i = 0; i < l2TableBuffer.length; i += L2_ENTRY_SIZE) {
          if (this.#getClusterOffset(l2TableBuffer, i) !== 0) {
            count++
          }
        }
      }
    })
    return count
  }

  hasBlock(index: number): boolean {
    if (this.#nbClusterPerL2Table === 0) {
      throw new Error(`QcowDisk.init() has not been called`)
    }

    const l1Index = Math.floor(index / this.#nbClusterPerL2Table)
    const l2TableBuffer = this.#l2Tables[l1Index]

    // no L2 table for this L1 slot, index region is unallocated
    if (!l2TableBuffer) {
      return false
    }

    const l2Index = index % this.#nbClusterPerL2Table

    // block index beyond the virtual disk's extent for this L2 table
    if (l2Index * L2_ENTRY_SIZE >= l2TableBuffer.length) {
      return false
    }

    const offset = this.#getClusterOffset(l2TableBuffer, l2Index * L2_ENTRY_SIZE)

    return offset !== 0
  }
}
