import { deflateSync } from 'node:zlib'
import type { FileAccessor } from '@xen-orchestra/disk-transform'

import {
  COMPRESSION_NONE,
  DEFAULT_GRAIN_SIZE_SECTORS,
  DEFAULT_NB_GRAIN_TABLE_ENTRIES,
  FLAG_NEW_LINE_TEST,
  FLAG_ZEROED_GRAIN_TABLE_ENTRY,
  GRAIN_DIRECTORY_AT_END,
  GRAIN_MARKER_HEADER_SIZE,
  GRAIN_TABLE_ENTRY_SIZE,
  MARKER_EOS,
  MARKER_FOOTER,
  roundToSector,
  SECTOR_SIZE,
  ZEROED_GRAIN_TABLE_ENTRY,
} from './_constants.mjs'
import { packStreamOptimizedHeader } from './_header.mjs'

const GRAIN_TABLE_SIZE = DEFAULT_NB_GRAIN_TABLE_ENTRIES * GRAIN_TABLE_ENTRY_SIZE

/**
 * Files in memory. Like the local handler of `@xen-orchestra/fs`, a read past the end of the file fails.
 */
export class MemoryAccessor implements FileAccessor {
  readonly isEncrypted = false
  readonly files: Record<string, Buffer>
  readonly reads: Array<{ position: number; length: number }> = []
  nbOpened = 0
  nbClosed = 0
  /** simulates the accessors which don't fail on an incomplete read */
  maxBytesRead = Infinity
  #opened = new Map<number, string>()

  constructor(files: Record<string, Buffer>) {
    this.files = files
  }

  #getFile(path: string): Buffer {
    const file = this.files[path]
    if (file === undefined) {
      throw new Error(`ENOENT: ${path}`)
    }
    return file
  }

  async openFile(path: string): Promise<number> {
    this.#getFile(path)
    const fd = this.nbOpened++
    this.#opened.set(fd, path)
    return fd
  }
  async closeFile(fd: number): Promise<void> {
    if (!this.#opened.delete(fd)) {
      throw new Error(`EBADF: ${fd}`)
    }
    this.nbClosed++
  }
  async getSize(path: string): Promise<number> {
    return this.#getFile(path).length
  }
  async read(fd: string | number, buffer: Buffer, position: number) {
    const path = typeof fd === 'string' ? fd : this.#opened.get(fd)
    if (path === undefined) {
      throw new Error(`EBADF: ${fd}`)
    }
    const file = this.#getFile(path)
    if (position < 0 || position + buffer.length > file.length) {
      throw new Error(`read of ${buffer.length} bytes at ${position} is past the end of the file`)
    }
    this.reads.push({ position, length: buffer.length })
    const bytesRead = file.copy(buffer, 0, position, position + Math.min(buffer.length, this.maxBytesRead))
    return { bytesRead, buffer }
  }

  list = notImplemented
  readFile = notImplemented
  writeFile = notImplemented
  mktree = notImplemented
  rmtree = notImplemented
  unlink = notImplemented
  outputStream = notImplemented
  rename = notImplemented
}

async function notImplemented(): Promise<never> {
  throw new Error('not implemented')
}

export function createDescriptor({
  capacitySectors,
  createType = 'monolithicSparse',
  extents = [`RW ${capacitySectors} SPARSE "disk.vmdk"`],
  parentCid = 'ffffffff',
  parentFileNameHint,
}: {
  capacitySectors: number
  createType?: string
  extents?: string[]
  parentCid?: string
  parentFileNameHint?: string
}): string {
  return [
    '# Disk DescriptorFile',
    'version=1',
    'CID=12345678',
    `parentCID=${parentCid}`,
    ...(parentFileNameHint === undefined ? [] : [`parentFileNameHint="${parentFileNameHint}"`]),
    `createType="${createType}"`,
    ...extents,
    '',
  ].join('\n')
}

export interface SparseVmdk {
  file: Buffer
  /** byte offset of the header that gives the place of the tables */
  headerOffset: number
  /** byte offset of the grain directory */
  directoryOffset: number
  /** byte offset of each grain table, by index */
  tableOffsets: number[]
  /** byte offset of each grain (of its marker if it is compressed), by index */
  grainOffsets: Map<number, number>
}

/**
 * Builds a sparse extent, small enough to be altered by a test.
 *
 * @param grains content of the allocated grains, in the order of the file, `zeroed` for a grain without data
 * @param tablesAtEnd with a footer when the grains are compressed, like the exports of ESXi
 * @param tableGapSectors free space after each table, so that they don't follow each other
 */
export function buildSparseVmdk({
  capacitySectors,
  compressed = false,
  descriptor = createDescriptor({ capacitySectors }),
  grains = new Map(),
  grainSizeSectors = DEFAULT_GRAIN_SIZE_SECTORS,
  tableGapSectors = 0,
  tablesAtEnd = false,
}: {
  capacitySectors: number
  compressed?: boolean
  descriptor?: string
  grains?: Map<number, Buffer | 'zeroed'>
  grainSizeSectors?: number
  tableGapSectors?: number
  tablesAtEnd?: boolean
}): SparseVmdk {
  const chunks: Buffer[] = []
  let offset = 0
  const append = (data: Buffer): number => {
    const position = offset
    const chunk = Buffer.alloc(roundToSector(data.length))
    data.copy(chunk)
    chunks.push(chunk)
    offset += chunk.length
    return position
  }

  const descriptorArea = Buffer.alloc(4 * SECTOR_SIZE)
  descriptorArea.write(descriptor)
  const nbTables = Math.ceil(capacitySectors / grainSizeSectors / DEFAULT_NB_GRAIN_TABLE_ENTRIES)
  const directory = Buffer.alloc(roundToSector(nbTables * GRAIN_TABLE_ENTRY_SIZE))
  const tables = Array.from({ length: nbTables }, () => Buffer.alloc(GRAIN_TABLE_SIZE + tableGapSectors * SECTOR_SIZE))
  let directoryOffset = 0
  let tableOffsets: number[] = []
  const grainOffsets = new Map<number, number>()

  const appendTables = () => {
    directoryOffset = append(directory)
    tableOffsets = tables.map(append)
  }
  const appendGrains = () => {
    for (const [index, data] of grains) {
      if (data === 'zeroed') {
        continue
      }
      if (compressed) {
        const deflated = deflateSync(data)
        const marker = Buffer.alloc(GRAIN_MARKER_HEADER_SIZE)
        marker.writeBigUInt64LE(BigInt(index * grainSizeSectors), 0)
        marker.writeUInt32LE(deflated.length, 8)
        grainOffsets.set(index, append(Buffer.concat([marker, deflated])))
      } else {
        grainOffsets.set(index, append(data))
      }
    }
  }
  const createHeader = (grainDirectoryOffsetSectors: number): Buffer => {
    const header = packStreamOptimizedHeader({
      capacitySectors,
      grainSizeSectors,
      descriptorSizeSectors: descriptorArea.length / SECTOR_SIZE,
      numGTEsPerGT: DEFAULT_NB_GRAIN_TABLE_ENTRIES,
      grainDirectoryOffsetSectors,
      rGrainDirectoryOffsetSectors: 0,
      overheadSectors: DEFAULT_GRAIN_SIZE_SECTORS,
    })
    const hasZeroedGrains = [...grains.values()].includes('zeroed')
    if (!compressed) {
      header.writeUInt32LE(hasZeroedGrains ? 2 : 1, 4)
      header.writeUInt32LE(FLAG_NEW_LINE_TEST, 8)
      header.writeUInt16LE(COMPRESSION_NONE, 77)
    }
    if (hasZeroedGrains) {
      header.writeUInt32LE((header.readUInt32LE(8) | FLAG_ZEROED_GRAIN_TABLE_ENTRY) >>> 0, 8)
    }
    return header
  }

  append(Buffer.alloc(SECTOR_SIZE))
  append(descriptorArea)
  if (tablesAtEnd) {
    appendGrains()
    appendTables()
  } else {
    appendTables()
    appendGrains()
  }

  let headerOffset = 0
  const hasFooter = tablesAtEnd && compressed
  if (hasFooter) {
    append(createMarker(MARKER_FOOTER))
    headerOffset = append(createHeader(directoryOffset / SECTOR_SIZE))
    append(createMarker(MARKER_EOS))
  }

  const file = Buffer.concat(chunks)
  createHeader(hasFooter ? GRAIN_DIRECTORY_AT_END : directoryOffset / SECTOR_SIZE).copy(file)
  tableOffsets.forEach((tableOffset, i) =>
    file.writeUInt32LE(tableOffset / SECTOR_SIZE, directoryOffset + i * GRAIN_TABLE_ENTRY_SIZE)
  )
  for (const [index, data] of grains) {
    const entry = data === 'zeroed' ? ZEROED_GRAIN_TABLE_ENTRY : grainOffsets.get(index)! / SECTOR_SIZE
    file.writeUInt32LE(entry, getEntryOffset(tableOffsets, index))
  }
  return { file, headerOffset, directoryOffset, tableOffsets, grainOffsets }
}

/** @returns the byte offset of the entry of a grain in its grain table */
export function getEntryOffset(tableOffsets: number[], grainIndex: number): number {
  return (
    tableOffsets[Math.floor(grainIndex / DEFAULT_NB_GRAIN_TABLE_ENTRIES)] +
    (grainIndex % DEFAULT_NB_GRAIN_TABLE_ENTRIES) * GRAIN_TABLE_ENTRY_SIZE
  )
}

export function createMarker(type: number): Buffer {
  const marker = Buffer.alloc(SECTOR_SIZE)
  marker.writeUInt32LE(type, 12)
  return marker
}
