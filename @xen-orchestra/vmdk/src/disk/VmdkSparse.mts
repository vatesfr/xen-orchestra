import { type DiskBlock, DiskLifecycle, type FileAccessor, RandomAccessDisk } from '@xen-orchestra/disk-transform'

import {
  COMPRESSION_DEFLATE,
  FLAG_ZEROED_GRAIN_TABLE_ENTRY,
  GRAIN_DIRECTORY_AT_END,
  GRAIN_MARKER_HEADER_SIZE,
  GRAIN_TABLE_ENTRY_SIZE,
  MARKER_EOS,
  MARKER_FOOTER,
  MAX_DESCRIPTOR_SIZE,
  MAX_GRAIN_TABLES_SIZE,
  SECTOR_SIZE,
  SPARSE_HEADER_SIZE,
  ZEROED_GRAIN_TABLE_ENTRY,
} from '../_constants.mjs'
import { checkSparseHeader, unpackSparseHeader, type VmdkSparseHeader } from '../_header.mjs'
import { inflate } from '../_inflate.mjs'
import { parseDescriptor, type VmdkDescriptor } from '../_parseDescriptor.mjs'
import { readBytes } from '../_readBytes.mjs'

const NO_PARENT_CID = 'ffffffff'

/** grain tables that follow each other in the file are read together, up to this size */
const MAX_TABLES_READ_SIZE = 1024 * 1024

interface VmdkSparseMetadata {
  readonly header: VmdkSparseHeader
  readonly descriptor: VmdkDescriptor
  /** in bytes */
  readonly grainSize: number
  /** in bytes, end of the header and of the descriptor: neither a table nor a grain can be before */
  readonly dataStart: number
  /** the ones without any grain are left out */
  readonly grainTables: Map<number, Buffer>
}

/**
 * Checks a metadata marker: a null size, which is what distinguishes it from a grain marker, then its type
 */
function isMetadataMarker(sector: Buffer, type: number): boolean {
  return sector.readUInt32LE(8) === 0 && sector.readUInt32LE(12) === type
}

/**
 * Reads a sparse extent with an embedded descriptor: `monolithicSparse` and `streamOptimized`.
 *
 * Both are the same format, the header tells whether the grains are compressed and where the tables are.
 * The layout is described in ../../docs/vmdk.md
 */
export class VmdkSparse extends RandomAccessDisk {
  #accessor: FileAccessor
  #path: string
  #lifecycle = new DiskLifecycle()
  #fd: number | undefined
  #fileSize = 0
  #metadata: VmdkSparseMetadata | undefined

  constructor(accessor: FileAccessor, path: string) {
    super()
    this.#accessor = accessor
    this.#path = path
  }

  get #loaded(): VmdkSparseMetadata {
    if (this.#metadata === undefined) {
      throw new Error(`init() must be called before using the disk ${this.#path}`)
    }
    return this.#metadata
  }

  init(): Promise<void> {
    return this.#lifecycle.init(async () => {
      this.#fd = await this.#accessor.openFile(this.#path)
      this.#fileSize = await this.#accessor.getSize(this.#path)

      const header = await this.#readHeader()
      checkSparseHeader(header, this.#fileSize)
      const descriptor = await this.#readDescriptor(header)
      const dataStart = (header.descriptorOffsetSectors + header.descriptorSizeSectors) * SECTOR_SIZE
      const grainTables = await this.#readGrainTables(header, dataStart)

      this.#metadata = {
        header,
        descriptor,
        grainSize: header.grainSizeSectors * SECTOR_SIZE,
        dataStart,
        grainTables,
      }
    }, this.#path)
  }

  close(): Promise<void> {
    return this.#lifecycle.close(async () => {
      const fd = this.#fd
      if (fd !== undefined) {
        this.#fd = undefined
        await this.#accessor.closeFile(fd)
      }
    })
  }

  async #read(position: number, length: number): Promise<Buffer> {
    if (this.#fd === undefined) {
      throw new Error(`the disk ${this.#path} is not opened`)
    }
    return readBytes(this.#accessor, this.#fd, { fileSize: this.#fileSize, length, position })
  }

  /**
   * @returns the header that gives the place of the grain directory: the copy at the end of the file if the first one
   * does not have it
   */
  async #readHeader(): Promise<VmdkSparseHeader> {
    const header = unpackSparseHeader(await this.#read(0, SPARSE_HEADER_SIZE))
    if (header.grainDirectoryOffsetSectors !== GRAIN_DIRECTORY_AT_END) {
      return header
    }

    try {
      // footer marker, copy of the header, end of stream marker
      const end = await this.#read(Math.max(0, this.#fileSize - 3 * SECTOR_SIZE), 3 * SECTOR_SIZE)
      if (!isMetadataMarker(end, MARKER_FOOTER)) {
        throw new Error('the footer marker is missing')
      }
      if (!isMetadataMarker(end.subarray(2 * SECTOR_SIZE), MARKER_EOS)) {
        throw new Error('the end of stream marker is missing')
      }
      return unpackSparseHeader(end.subarray(SECTOR_SIZE, 2 * SECTOR_SIZE))
    } catch (error) {
      throw new Error(
        `the VMDK file is truncated or corrupted, its footer can't be read: ${(error as Error).message}`,
        {
          cause: error,
        }
      )
    }
  }

  async #readDescriptor({ descriptorOffsetSectors, descriptorSizeSectors }: VmdkSparseHeader): Promise<VmdkDescriptor> {
    const size = descriptorSizeSectors * SECTOR_SIZE
    if (descriptorOffsetSectors < 0 || size < 0 || size > MAX_DESCRIPTOR_SIZE) {
      throw new Error(
        `invalid VMDK, descriptor of ${descriptorSizeSectors} sectors at the sector ${descriptorOffsetSectors}`
      )
    }

    let content = ''
    if (descriptorOffsetSectors > 0 && size > 0) {
      try {
        content = (await this.#read(descriptorOffsetSectors * SECTOR_SIZE, size)).toString()
      } catch (error) {
        throw new Error(`can't read the descriptor of the VMDK: ${(error as Error).message}`, { cause: error })
      }
    }
    // the extents of a split disk are sparse extents too, but their descriptor is in another file
    if (content === '' || content.startsWith('\0')) {
      throw new Error('split disks are not supported, this extent has no descriptor')
    }
    const descriptor = parseDescriptor(content)
    if (descriptor.extents.length > 1) {
      throw new Error(`split disks are not supported, this one has ${descriptor.extents.length} extents`)
    }
    return descriptor
  }

  /**
   * @returns the tables with at least one grain, by index in the grain directory
   */
  async #readGrainTables(header: VmdkSparseHeader, dataStart: number): Promise<Map<number, Buffer>> {
    const { capacitySectors, grainDirectoryOffsetSectors, grainSizeSectors, numGTEsPerGT } = header
    const nbGrains = Math.ceil(capacitySectors / grainSizeSectors)
    const nbTables = Math.ceil(nbGrains / numGTEsPerGT)
    const tableSize = numGTEsPerGT * GRAIN_TABLE_ENTRY_SIZE
    const directory = await this.#read(grainDirectoryOffsetSectors * SECTOR_SIZE, nbTables * GRAIN_TABLE_ENTRY_SIZE)

    const getTableOffset = (index: number) => directory.readUInt32LE(index * GRAIN_TABLE_ENTRY_SIZE) * SECTOR_SIZE

    // entries sharing the same table would use far more memory than the size of the file
    let nbPresent = 0
    for (let i = 0; i < nbTables; i++) {
      if (getTableOffset(i) !== 0) {
        nbPresent++
      }
    }
    if (nbPresent * tableSize > this.#fileSize) {
      throw new Error(`invalid VMDK, ${nbPresent} grain tables do not fit in a file of ${this.#fileSize} bytes`)
    }

    const emptyTable = Buffer.alloc(tableSize)
    const grainTables = new Map<number, Buffer>()
    const maxTablesPerRead = MAX_TABLES_READ_SIZE / tableSize

    let first = 0
    while (first < nbTables) {
      const offset = getTableOffset(first)
      if (offset === 0) {
        first++
        continue
      }

      let nbToRead = 1
      while (
        nbToRead < maxTablesPerRead &&
        first + nbToRead < nbTables &&
        getTableOffset(first + nbToRead) === offset + nbToRead * tableSize
      ) {
        nbToRead++
      }
      // tables that follow each other can only be wrong from the first one, or from the end of the file
      const nbInFile = Math.floor((this.#fileSize - offset) / tableSize)
      if (offset < dataStart || nbInFile < nbToRead) {
        const wrong = offset < dataStart ? first : first + Math.max(0, nbInFile)
        throw new Error(
          `invalid VMDK, the grain table ${wrong} is not inside the file, sector ${getTableOffset(wrong) / SECTOR_SIZE}`
        )
      }

      const tables = await this.#read(offset, nbToRead * tableSize)
      for (let i = 0; i < nbToRead; i++) {
        const index = first + i
        // the end of the last table is past the end of the disk
        const length = Math.min(numGTEsPerGT, nbGrains - index * numGTEsPerGT) * GRAIN_TABLE_ENTRY_SIZE
        const table = tables.subarray(i * tableSize, i * tableSize + length)
        if (!table.equals(emptyTable.subarray(0, length))) {
          // a copy: a view would keep the whole read in memory
          grainTables.set(index, Buffer.from(table))
        }
      }
      if (grainTables.size * tableSize > MAX_GRAIN_TABLES_SIZE) {
        throw new Error(`unsupported VMDK, its grain tables use more than ${MAX_GRAIN_TABLES_SIZE} bytes`)
      }
      first += nbToRead
    }
    return grainTables
  }

  getVirtualSize(): number {
    return this.#loaded.header.capacitySectors * SECTOR_SIZE
  }

  getBlockSize(): number {
    return this.#loaded.grainSize
  }

  isDifferencing(): boolean {
    const { parentCid, parentFileNameHint } = this.#loaded.descriptor
    return (parentCid !== undefined && parentCid !== NO_PARENT_CID) || Boolean(parentFileNameHint)
  }

  instantiateParent(): RandomAccessDisk {
    const { parentCid, parentFileNameHint } = this.#loaded.descriptor
    throw new Error(
      `chains of VMDK are not supported yet, can't open the parent of ${this.#path}: ${parentFileNameHint ?? `CID ${parentCid}`}`
    )
  }

  /**
   * @returns the entry of the grain table: 0 if the grain is not in this file, its sector otherwise
   */
  #getEntry(index: number): number {
    const { grainTables, header } = this.#loaded
    const table = grainTables.get(Math.floor(index / header.numGTEsPerGT))
    const offset = (index % header.numGTEsPerGT) * GRAIN_TABLE_ENTRY_SIZE
    if (table === undefined || !Number.isInteger(index) || offset >= table.length) {
      return 0
    }
    return table.readUInt32LE(offset)
  }

  hasBlock(index: number): boolean {
    return this.#getEntry(index) !== 0
  }

  /**
   * @returns the indexes in ascending order
   */
  getBlockIndexes(): Array<number> {
    const { grainTables, header } = this.#loaded
    const indexes: number[] = []
    for (const [tableIndex, table] of grainTables) {
      for (let offset = 0; offset < table.length; offset += GRAIN_TABLE_ENTRY_SIZE) {
        if (table.readUInt32LE(offset) !== 0) {
          indexes.push(tableIndex * header.numGTEsPerGT + offset / GRAIN_TABLE_ENTRY_SIZE)
        }
      }
    }
    return indexes
  }

  getBlockIndexesCount(): number {
    let count = 0
    for (const table of this.#loaded.grainTables.values()) {
      for (let offset = 0; offset < table.length; offset += GRAIN_TABLE_ENTRY_SIZE) {
        if (table.readUInt32LE(offset) !== 0) {
          count++
        }
      }
    }
    return count
  }

  async readBlock(index: number): Promise<DiskBlock> {
    const { grainSize, header } = this.#loaded
    const sector = this.#getEntry(index)
    if (sector === 0) {
      throw new Error(`can't read unallocated block, index:${index}`)
    }

    // zeros after the end of the disk, whatever the file has there
    const data = Buffer.alloc(grainSize)
    if (sector === ZEROED_GRAIN_TABLE_ENTRY && (header.flags & FLAG_ZEROED_GRAIN_TABLE_ENTRY) !== 0) {
      return { index, data }
    }
    try {
      const usedSize = Math.min(grainSize, this.getVirtualSize() - index * grainSize)
      const grain = await this.#readGrain(index, sector, usedSize)
      grain.copy(data, 0, 0, usedSize)
    } catch (error) {
      throw new Error(`can't read the block ${index} of ${this.#path}: ${(error as Error).message}`, { cause: error })
    }
    return { index, data }
  }

  /**
   * @param usedSize size of the part of the grain which is inside the disk: only the last grain can be shorter
   * @returns at least `usedSize` bytes
   */
  async #readGrain(index: number, sector: number, usedSize: number): Promise<Buffer> {
    const { dataStart, grainSize, header } = this.#loaded
    const position = sector * SECTOR_SIZE
    if (position < dataStart || position >= this.#fileSize) {
      throw new Error(`its data are not inside the file, sector ${sector}`)
    }
    if (header.compressionMethod !== COMPRESSION_DEFLATE) {
      return this.#read(position, usedSize)
    }

    // the length is only known by the marker, which is followed by the start of the data
    const start = await this.#read(position, Math.min(SECTOR_SIZE, this.#fileSize - position))
    if (start.length < GRAIN_MARKER_HEADER_SIZE) {
      throw new Error(`its marker is past the end of the file, sector ${sector}`)
    }
    const foundSector = start.readBigUInt64LE(0)
    const expectedSector = index * header.grainSizeSectors
    if (foundSector !== BigInt(expectedSector)) {
      throw new Error(`found the data of the sector ${foundSector} instead of the sector ${expectedSector}`)
    }
    const compressedLength = start.readUInt32LE(8)
    if (compressedLength === 0 || compressedLength > 2 * grainSize) {
      throw new Error(`invalid compressed length: ${compressedLength}`)
    }

    const end = GRAIN_MARKER_HEADER_SIZE + compressedLength
    let compressed = start.subarray(GRAIN_MARKER_HEADER_SIZE, end)
    if (end > start.length) {
      const rest = await this.#read(position + start.length, end - start.length)
      compressed = Buffer.concat([compressed, rest])
    }
    const grain = await inflate(compressed, grainSize)
    if (grain.length < usedSize) {
      throw new Error(`expected ${usedSize} bytes, got ${grain.length} once decompressed`)
    }
    return grain
  }
}
