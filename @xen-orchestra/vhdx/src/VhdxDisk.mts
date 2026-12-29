import { type DiskBlock, RandomAccessDisk } from '@xen-orchestra/disk-transform'

import {
  HEADER_SECTION_SIZE,
  MiB,
  parseCurrentHeader,
  parseMetadata,
  parseRegions,
  type VhdxHeader,
  type VhdxMetadata,
} from './format.mjs'
import { OrderedDiskChain } from './OrderedDiskChain.mjs'
import { toBlockSize } from './toBlockSize.mjs'
import { VhdxError } from './VhdxError.mjs'

// states of a payload block in the BAT
const PAYLOAD_BLOCK_NOT_PRESENT = 0
const PAYLOAD_BLOCK_UNDEFINED = 1
const PAYLOAD_BLOCK_ZERO = 2
const PAYLOAD_BLOCK_UNMAPPED = 3
const PAYLOAD_BLOCK_FULLY_PRESENT = 6
const PAYLOAD_BLOCK_PARTIALLY_PRESENT = 7
// state of a sector bitmap block in the BAT
const SB_BLOCK_PRESENT = 6

const BAT_ENTRY_SIZE = 8
const SECTOR_BITMAP_BLOCK_SIZE = MiB

export interface VhdxDiskOptions {
  /**
   * The disk has blocks of this size when the payload blocks of the file are bigger: a power of two of at
   * least 1 MiB. By default, the blocks of the disk are the payload blocks of the file.
   */
  readonly maxBlockSize?: number
}

interface Vhdx {
  header: VhdxHeader
  metadata: VhdxMetadata
  /** the part of the BAT that describes the virtual disk, read once */
  bat: Buffer
  /** size of a block of the disk */
  blockSize: number
  /** number of blocks of the disk, the last one can be partial */
  blockCount: number
  /** number of blocks of the disk in a payload block of the file */
  blocksPerPayloadBlock: number
  /** number of payload blocks described by one sector bitmap block */
  chunkRatio: number
  /** see #readPresentParts */
  presentParts?: Buffer
}

function readBatEntry(bat: Buffer, batIndex: number): { state: number; offset: number } {
  const low = bat.readUInt32LE(batIndex * BAT_ENTRY_SIZE)
  const high = bat.readUInt32LE(batIndex * BAT_ENTRY_SIZE + 4)
  // state in the 3 lower bits, offset in the file in MiB in the 44 upper bits
  return { state: low & 7, offset: (high * 2 ** 12 + (low >>> 20)) * MiB }
}

/**
 * One VHDX file, read only, without log replay.
 *
 * Block semantics, chosen so that a `DiskChain` of the files of a chain (all with the same block size)
 * reads the same content as Hyper-V, and so that the blocks of a file are the ones a later differencing
 * pass must transfer:
 *
 * - `hasBlock(i)` is true when this file alone decides at least a part of the content of the block:
 *   - FULLY_PRESENT, PARTIALLY_PRESENT: the data is, at least partly, in this file. With `maxBlockSize`, a
 *     part of a PARTIALLY_PRESENT payload block is a block of the disk only if one of its sectors is in this file
 *   - ZERO, UNMAPPED, UNDEFINED in a differencing file: the block hides the one of the parent. It reads as
 *     zeros: this is mandatory for ZERO, allowed for the other ones (content undefined by the
 *     specification), and what Hyper-V does (TRIM on a differencing disk has been checked)
 * - `hasBlock(i)` is false when the block is absent: NOT_PRESENT in a differencing file (transparent: the
 *   parent decides), and any state without data in a non differencing file (it reads as zeros)
 * - `readBlock(i)` always returns the final content of the block, as a buffer of the block size (padded
 *   with zeros after the end of the virtual disk): for a PARTIALLY_PRESENT block, the sectors absent from
 *   this file are read in the parent chain, which is opened on demand
 *
 * The block size differs from one file of a chain to the other: use `openChain()` to read a whole chain.
 * A payload block of the default size of a dynamic disk is 32 MiB: with `maxBlockSize`, the disk has smaller
 * blocks, and reading one only reads this part of the payload block, in this file and in its parents.
 */
export abstract class VhdxDisk extends RandomAccessDisk {
  /** identifies the file in the errors */
  readonly path: string
  readonly #maxBlockSize: number | undefined
  #initPromise: Promise<void> | undefined
  #vhdx: Vhdx | undefined
  #parentPromise: Promise<VhdxDisk> | undefined
  #parentChainPromise: Promise<RandomAccessDisk> | undefined

  constructor(path: string, { maxBlockSize }: VhdxDiskOptions = {}) {
    super()
    if (maxBlockSize !== undefined && (maxBlockSize < MiB || (maxBlockSize & (maxBlockSize - 1)) !== 0)) {
      throw new RangeError(`maxBlockSize must be a power of two of at least 1 MiB, got ${maxBlockSize}`)
    }
    this.path = path
    this.#maxBlockSize = maxBlockSize
  }

  /**
   * Reads exactly `length` bytes at `offset` in the file, or fails
   *
   * The file can be opened lazily. The subclass must override `close()` to release it, and call `super.close()`
   */
  abstract readBuffer(offset: number, length: number): Promise<Buffer>

  /**
   * The parent given by the parent locator of this differencing file, not initialized. It must be created
   * with `maxBlockSize: this.getBlockSize()`: a parent can't have bigger blocks than its child.
   */
  abstract instantiateParent(): VhdxDisk

  get #file(): Vhdx {
    if (this.#vhdx === undefined) {
      throw new Error(`VhdxDisk.init() has not been called for ${this.path}`)
    }
    return this.#vhdx
  }

  get header(): VhdxHeader {
    return this.#file.header
  }

  get metadata(): VhdxMetadata {
    return this.#file.metadata
  }

  init(): Promise<void> {
    this.#initPromise ??= this.#init()
    return this.#initPromise
  }

  async #init(): Promise<void> {
    const { path } = this
    const headerSection = await this.readBuffer(0, HEADER_SECTION_SIZE)
    const header = parseCurrentHeader(headerSection, path)
    const regions = parseRegions(headerSection, path)

    const metadata = parseMetadata(await this.readBuffer(regions.metadata.offset, regions.metadata.length), path)

    const { blockSize: payloadBlockSize, hasParent, logicalSectorSize, virtualSize } = metadata
    const payloadBlockCount = Math.ceil(virtualSize / payloadBlockSize)
    const chunkRatio = (2 ** 23 * logicalSectorSize) / payloadBlockSize
    // one sector bitmap entry follows each group of chunkRatio payload entries. The ones after the last
    // payload entry are only needed by a differencing file
    const batEntryCount = hasParent
      ? Math.ceil(payloadBlockCount / chunkRatio) * (chunkRatio + 1)
      : payloadBlockCount + Math.floor((payloadBlockCount - 1) / chunkRatio)
    if (batEntryCount * BAT_ENTRY_SIZE > regions.bat.length) {
      throw new VhdxError('VHDX_INVALID', `${path}: the BAT is too small for the virtual size`, { path })
    }
    const bat = await this.readBuffer(regions.bat.offset, batEntryCount * BAT_ENTRY_SIZE)

    const blockSize = Math.min(payloadBlockSize, this.#maxBlockSize ?? payloadBlockSize)
    const vhdx: Vhdx = {
      header,
      metadata,
      bat,
      blockSize,
      blockCount: Math.ceil(virtualSize / blockSize),
      blocksPerPayloadBlock: payloadBlockSize / blockSize,
      chunkRatio,
    }
    if (hasParent && vhdx.blocksPerPayloadBlock > 1) {
      vhdx.presentParts = await this.#readPresentParts(vhdx)
    }
    this.#vhdx = vhdx
  }

  /**
   * When the blocks of the disk are smaller than the payload blocks of the file, a part of a PARTIALLY_PRESENT
   * payload block is a block of the disk only if at least one of its sectors is in the file. Otherwise, a
   * sector written in a payload block of 32 MiB would put 32 MiB in a delta.
   *
   * It costs, when the file is opened, a read of 1 MiB per sector bitmap block with such a payload block:
   * there is one sector bitmap block per 4 GiB of virtual disk (32 GiB with 4096 bytes sectors).
   *
   * @returns one bit per block of the disk, set when the block is such a part
   */
  async #readPresentParts(vhdx: Vhdx): Promise<Buffer> {
    const { bat, blockCount, blockSize, blocksPerPayloadBlock, chunkRatio, metadata } = vhdx
    const presentParts = Buffer.alloc(Math.ceil(blockCount / 8))
    const payloadBlockCount = Math.ceil(blockCount / blocksPerPayloadBlock)
    const blocksPerChunk = chunkRatio * blocksPerPayloadBlock
    const bitmapBytesPerBlock = blockSize / metadata.logicalSectorSize / 8
    for (let chunkIndex = 0; chunkIndex * chunkRatio < payloadBlockCount; chunkIndex++) {
      let bitmap: Buffer | undefined
      const endPayloadIndex = Math.min((chunkIndex + 1) * chunkRatio, payloadBlockCount)
      for (let payloadIndex = chunkIndex * chunkRatio; payloadIndex < endPayloadIndex; payloadIndex++) {
        if (readBatEntry(bat, payloadIndex + chunkIndex).state !== PAYLOAD_BLOCK_PARTIALLY_PRESENT) {
          continue
        }
        bitmap ??= await this.readBuffer(
          this.#getSectorBitmapOffset(vhdx, chunkIndex, payloadIndex * blocksPerPayloadBlock),
          SECTOR_BITMAP_BLOCK_SIZE
        )
        const endIndex = Math.min((payloadIndex + 1) * blocksPerPayloadBlock, blockCount)
        for (let index = payloadIndex * blocksPerPayloadBlock; index < endIndex; index++) {
          const start = (index - chunkIndex * blocksPerChunk) * bitmapBytesPerBlock
          if (bitmap.subarray(start, start + bitmapBytesPerBlock).some(byte => byte !== 0)) {
            presentParts[index >> 3] |= 1 << (index & 7)
          }
        }
      }
    }
    return presentParts
  }

  /**
   * A sector bitmap block describes chunkRatio payload blocks, with one bit per sector
   *
   * @returns the offset in the file of the sector bitmap block
   */
  #getSectorBitmapOffset({ bat, chunkRatio }: Vhdx, chunkIndex: number, blockIndex: number): number {
    const { state, offset } = readBatEntry(bat, chunkIndex * (chunkRatio + 1) + chunkRatio)
    if (state !== SB_BLOCK_PRESENT) {
      throw new VhdxError(
        'VHDX_INVALID',
        `${this.path}: no sector bitmap for the partially present block ${blockIndex}`,
        { path: this.path, blockIndex }
      )
    }
    return offset
  }

  /**
   * Closes the parent chain if this disk has opened it. Can be called several times
   */
  async close(): Promise<void> {
    const parentPromise = this.#parentPromise
    if (parentPromise !== undefined) {
      const parent = await parentPromise.catch(() => undefined) // whoever asked for the parent has the error
      await parent?.close()
    }
  }

  getVirtualSize(): number {
    return this.metadata.virtualSize
  }

  getBlockSize(): number {
    return this.#file.blockSize
  }

  isDifferencing(): boolean {
    return this.metadata.hasParent
  }

  /**
   * @returns the BAT entry of the payload block that contains a block of the disk
   */
  #readPayloadEntry(index: number): { state: number; offset: number } {
    const { bat, blocksPerPayloadBlock, chunkRatio } = this.#file
    const payloadIndex = Math.floor(index / blocksPerPayloadBlock)
    return readBatEntry(bat, payloadIndex + Math.floor(payloadIndex / chunkRatio))
  }

  hasBlock(index: number): boolean {
    const { blockCount, presentParts } = this.#file
    if (index < 0 || index >= blockCount) {
      return false
    }
    const { state } = this.#readPayloadEntry(index)
    switch (state) {
      case PAYLOAD_BLOCK_FULLY_PRESENT:
        return true
      case PAYLOAD_BLOCK_PARTIALLY_PRESENT:
        return presentParts === undefined || ((presentParts[index >> 3] >> (index & 7)) & 1) === 1
      case PAYLOAD_BLOCK_NOT_PRESENT:
        return false
      case PAYLOAD_BLOCK_UNDEFINED:
      case PAYLOAD_BLOCK_ZERO:
      case PAYLOAD_BLOCK_UNMAPPED:
        // hides the parent
        return this.isDifferencing()
      default:
        throw new VhdxError('VHDX_INVALID', `${this.path}: invalid state ${state} for block ${index}`, {
          path: this.path,
          blockIndex: index,
        })
    }
  }

  getBlockIndexes(): Array<number> {
    const indexes: number[] = []
    const { blockCount } = this.#file
    for (let index = 0; index < blockCount; index++) {
      if (this.hasBlock(index)) {
        indexes.push(index)
      }
    }
    return indexes
  }

  async readBlock(index: number): Promise<DiskBlock> {
    if (!this.hasBlock(index)) {
      throw new VhdxError('VHDX_BLOCK_NOT_PRESENT', `${this.path}: block ${index} is not present`, {
        path: this.path,
        blockIndex: index,
      })
    }
    const { blockSize, blocksPerPayloadBlock } = this.#file
    const { state, offset } = this.#readPayloadEntry(index)
    if (state !== PAYLOAD_BLOCK_FULLY_PRESENT && state !== PAYLOAD_BLOCK_PARTIALLY_PRESENT) {
      return { index, data: Buffer.alloc(blockSize) }
    }
    if (state === PAYLOAD_BLOCK_PARTIALLY_PRESENT && !this.isDifferencing()) {
      throw new VhdxError('VHDX_INVALID', `${this.path}: block ${index} is partially present without a parent`, {
        path: this.path,
        blockIndex: index,
      })
    }

    // only the last block can be partial
    const length = Math.min(blockSize, this.getVirtualSize() - index * blockSize)
    let data = await this.readBuffer(offset + (index % blocksPerPayloadBlock) * blockSize, length)
    if (length < blockSize) {
      data = Buffer.concat([data], blockSize)
    }
    if (state === PAYLOAD_BLOCK_PARTIALLY_PRESENT) {
      await this.#fillFromParent(index, data, length)
    }
    return { index, data }
  }

  /**
   * Replaces the sectors of a block of a PARTIALLY_PRESENT payload block that are not in this file by the ones
   * of the parent chain
   */
  async #fillFromParent(index: number, data: Buffer, length: number): Promise<void> {
    const vhdx = this.#file
    const { blockSize, blocksPerPayloadBlock, chunkRatio } = vhdx
    const { logicalSectorSize } = vhdx.metadata

    const blocksPerChunk = chunkRatio * blocksPerPayloadBlock
    const chunkIndex = Math.floor(index / blocksPerChunk)
    const sectorCount = length / logicalSectorSize
    const firstSectorOfBlock = (index % blocksPerChunk) * (blockSize / logicalSectorSize)
    const bitmap = await this.readBuffer(
      this.#getSectorBitmapOffset(vhdx, chunkIndex, index) + firstSectorOfBlock / 8,
      Math.ceil(sectorCount / 8)
    )

    // a bit is set when the sector is in this file, the first sector being the lowest bit of the first byte
    const absentRanges: Array<{ start: number; end: number }> = []
    let firstAbsentSector: number | undefined
    for (let sector = 0; sector <= sectorCount; sector++) {
      const isAbsent = sector < sectorCount && ((bitmap[sector >> 3] >> (sector & 7)) & 1) === 0
      if (isAbsent && firstAbsentSector === undefined) {
        firstAbsentSector = sector
      } else if (!isAbsent && firstAbsentSector !== undefined) {
        absentRanges.push({ start: firstAbsentSector * logicalSectorSize, end: sector * logicalSectorSize })
        firstAbsentSector = undefined
      }
    }
    if (absentRanges.length === 0) {
      return
    }

    const parentChain = await this.#openParentChain()
    // a block absent from the whole parent chain reads as zeros
    const parentData = parentChain.hasBlock(index) ? (await parentChain.readBlock(index)).data : undefined
    for (const { start, end } of absentRanges) {
      if (parentData === undefined) {
        data.fill(0, start, end)
      } else {
        parentData.copy(data, start, start, end)
      }
    }
  }

  /**
   * Opens the parent and checks that it is the one this file has been created from
   */
  openParent(): Promise<VhdxDisk> {
    this.#parentPromise ??= this.#openParent()
    return this.#parentPromise
  }

  async #openParent(): Promise<VhdxDisk> {
    const { path } = this
    const parentLocator = this.metadata.parentLocator
    let parent: VhdxDisk
    try {
      parent = (await super.openParent()) as VhdxDisk
    } catch (error) {
      // instantiated, but its initialization has failed
      await this.parent?.close()
      if (error instanceof VhdxError && error.code === 'VHDX_OPEN_FAILED') {
        throw new VhdxError('VHDX_PARENT_NOT_FOUND', `${path}: parent not found`, { path, parentLocator }, error)
      }
      throw error
    }
    // the specification accepts both entries. parent_linkage2 is the null GUID in the files made by Hyper-V
    // that have been looked at. This detects a parent rewritten from the host, not a wrong file of the same
    // chain: an .avhdx keeps the DataWriteGuid of its parent while a VM writes into it
    const toGuid = (linkage: string | undefined) => linkage?.replace(/[{}]/g, '').toLowerCase()
    const { dataWriteGuid } = parent.header
    if (
      dataWriteGuid !== toGuid(parentLocator?.parent_linkage) &&
      dataWriteGuid !== toGuid(parentLocator?.parent_linkage2)
    ) {
      await parent.close()
      throw new VhdxError(
        'VHDX_PARENT_MISMATCH',
        `${path}: ${parent.path} has been modified since this file has been created from it`,
        { path, parentPath: parent.path, parentDataWriteGuid: dataWriteGuid, parentLocator }
      )
    }
    return parent
  }

  #openParentChain(): Promise<RandomAccessDisk> {
    this.#parentChainPromise ??= (async () => {
      const parent = await this.openParent()
      return toBlockSize(await parent.openChain(), this.getBlockSize())
    })()
    return this.#parentChainPromise
  }

  /**
   * Opens the parents of this file and returns the merged content of the whole chain, as a non differencing
   * disk with the block size of this disk. Closing it closes every file of the chain.
   *
   * A parent has at most the block size of its child: one with smaller blocks is adapted by `toBlockSize`.
   */
  async openChain(): Promise<RandomAccessDisk> {
    if (!this.isDifferencing()) {
      return this
    }
    return new OrderedDiskChain({ disks: [await this.#openParentChain(), this] })
  }
}
