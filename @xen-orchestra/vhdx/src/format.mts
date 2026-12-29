// Parsing of the on-disk structures of a VHDX file, see the MS-VHDX open specification.
// Everything is little endian.

import { crc32c } from './crc32c.mjs'
import { VhdxError } from './VhdxError.mjs'

export const KiB = 1024
export const MiB = 1024 * KiB

// the file type identifier, the two headers and the two region tables are in the first MiB, each one in its
// own 64 KiB slot
export const HEADER_SECTION_SIZE = 5 * 64 * KiB
const FILE_SIGNATURE = 'vhdxfile'
const HEADER_OFFSETS = [64 * KiB, 128 * KiB]
const HEADER_SIZE = 4 * KiB
const REGION_TABLE_OFFSETS = [192 * KiB, 256 * KiB]
const REGION_TABLE_SIZE = 64 * KiB

const NULL_GUID = '00000000-0000-0000-0000-000000000000'

const REGION_BAT = '2dc27766-f623-4200-9d64-115e9bfd4a08'
const REGION_METADATA = '8b7ca206-4790-4b9a-b8fe-575f050f886e'

const METADATA_FILE_PARAMETERS = 'caa16737-fa36-4d43-b3b6-33f0aa44e76b'
const METADATA_VIRTUAL_DISK_SIZE = '2fa54224-cd1b-4876-b211-5dbed83bf4b8'
const METADATA_VIRTUAL_DISK_ID = 'beca12ab-b2e6-4523-93ef-c309e000c746'
const METADATA_LOGICAL_SECTOR_SIZE = '8141bf1d-a96f-4709-ba47-f233a8faab5f'
const METADATA_PHYSICAL_SECTOR_SIZE = 'cda348c7-445d-4471-9cc9-e9885251c556'
const METADATA_PARENT_LOCATOR = 'a8d35f2d-b30b-454d-abf7-d3d84834ab0c'

const PARENT_LOCATOR_TYPE_VHDX = 'b04aefb7-d19e-4a81-b789-25b8e9445913'

export interface VhdxHeader {
  sequenceNumber: bigint
  /**
   * What the `parent_linkage` of a child must be. It does not identify the file nor its content: the
   * `.avhdx` of a checkpoint has the one of its parent, and keeps it while a running VM writes into it
   */
  dataWriteGuid: string
  /** the null GUID when the log is empty */
  logGuid: string
}

export interface VhdxRegion {
  offset: number
  length: number
}

export interface VhdxRegions {
  bat: VhdxRegion
  metadata: VhdxRegion
}

/**
 * The entries of a VHDX parent locator: `parent_linkage` and at least one of `relative_path`, `volume_path`
 * and `absolute_win32_path`
 */
export type VhdxParentLocator = Readonly<Record<string, string>>

export interface VhdxMetadata {
  /** the one of the file, see `VhdxDisk.getBlockSize()` for the one of the disk */
  blockSize: number
  hasParent: boolean
  virtualSize: number
  logicalSectorSize: number
  /** only for a differencing disk */
  parentLocator?: VhdxParentLocator
}

interface MetadataEntry {
  offset: number
  length: number
}

/**
 * A GUID is stored as a uint32, two uint16 (little endian) and 8 bytes: the first three groups of its
 * text representation are byte swapped compared to the file
 */
export function readGuid(buffer: Buffer, offset: number): string {
  const hex = (start: number, end: number) => buffer.toString('hex', offset + start, offset + end)
  return [
    buffer.readUInt32LE(offset).toString(16).padStart(8, '0'),
    buffer
      .readUInt16LE(offset + 4)
      .toString(16)
      .padStart(4, '0'),
    buffer
      .readUInt16LE(offset + 6)
      .toString(16)
      .padStart(4, '0'),
    hex(8, 10),
    hex(10, 16),
  ].join('-')
}

function readSafeUInt64(buffer: Buffer, offset: number, path: string): number {
  const value = buffer.readBigUInt64LE(offset)
  if (value > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new VhdxError('VHDX_INVALID', `${path}: 64 bits value out of range`, { path })
  }
  return Number(value)
}

/**
 * The checksum of a structure is computed with its own field (4 bytes at offset 4) filled with zeros
 */
function hasValidChecksum(structure: Buffer): boolean {
  const copy = Buffer.from(structure)
  copy.writeUInt32LE(0, 4)
  return crc32c(copy) === structure.readUInt32LE(4)
}

function parseHeader(buffer: Buffer, path: string): VhdxHeader | undefined {
  if (buffer.toString('latin1', 0, 4) !== 'head' || !hasValidChecksum(buffer)) {
    return undefined
  }
  const version = buffer.readUInt16LE(66)
  if (version !== 1) {
    throw new VhdxError('VHDX_UNSUPPORTED', `${path}: unsupported VHDX version ${version}`, { path })
  }
  return {
    sequenceNumber: buffer.readBigUInt64LE(8),
    dataWriteGuid: readGuid(buffer, 32),
    logGuid: readGuid(buffer, 48),
  }
}

/**
 * @param section the first HEADER_SECTION_SIZE bytes of the file
 * @returns the current header: the valid one with the highest sequence number
 */
export function parseCurrentHeader(section: Buffer, path: string): VhdxHeader {
  if (section.toString('latin1', 0, FILE_SIGNATURE.length) !== FILE_SIGNATURE) {
    throw new VhdxError('VHDX_INVALID', `${path} is not a VHDX file`, { path })
  }
  let current: VhdxHeader | undefined
  for (const offset of HEADER_OFFSETS) {
    const header = parseHeader(section.subarray(offset, offset + HEADER_SIZE), path)
    if (header !== undefined && (current === undefined || header.sequenceNumber > current.sequenceNumber)) {
      current = header
    }
  }
  if (current === undefined) {
    throw new VhdxError('VHDX_INVALID', `${path}: no valid header (signature or CRC-32C)`, { path })
  }
  if (current.logGuid !== NULL_GUID) {
    // the log would have to be replayed to get consistent metadata and BAT: this reader does not, and can not
    // without writing to the file. It is the case after a host crash, and most of the time for a file in use
    // (not always: an empty log does not mean that nobody writes into the file)
    throw new VhdxError(
      'VHDX_LOG_NOT_EMPTY',
      `${path}: the log is not empty, the file is in use or has not been closed cleanly`,
      { path, logGuid: current.logGuid }
    )
  }
  return current
}

/**
 * @param section the first HEADER_SECTION_SIZE bytes of the file
 */
export function parseRegions(section: Buffer, path: string): VhdxRegions {
  // the two tables are copies of each other
  const table = REGION_TABLE_OFFSETS.map(offset => section.subarray(offset, offset + REGION_TABLE_SIZE)).find(
    table => table.toString('latin1', 0, 4) === 'regi' && hasValidChecksum(table)
  )
  if (table === undefined) {
    throw new VhdxError('VHDX_INVALID', `${path}: no valid region table (signature or CRC-32C)`, { path })
  }
  const entryCount = table.readUInt32LE(8)
  if (entryCount > 2047) {
    throw new VhdxError('VHDX_INVALID', `${path}: invalid region table`, { path, entryCount })
  }
  const regions: Partial<VhdxRegions> = {}
  for (let i = 0; i < entryCount; i++) {
    const offset = 16 + i * 32
    const guid = readGuid(table, offset)
    const region = { offset: readSafeUInt64(table, offset + 16, path), length: table.readUInt32LE(offset + 24) }
    const required = (table.readUInt32LE(offset + 28) & 1) === 1
    if (guid === REGION_BAT) {
      regions.bat = region
    } else if (guid === REGION_METADATA) {
      regions.metadata = region
    } else if (required) {
      throw new VhdxError('VHDX_UNSUPPORTED', `${path}: unknown required region ${guid}`, { path, region: guid })
    }
  }
  const { bat, metadata } = regions
  if (bat === undefined || metadata === undefined) {
    throw new VhdxError('VHDX_INVALID', `${path}: missing BAT or metadata region`, { path })
  }
  return { bat, metadata }
}

function parseParentLocator(item: Buffer, path: string): VhdxParentLocator {
  const type = readGuid(item, 0)
  if (type !== PARENT_LOCATOR_TYPE_VHDX) {
    throw new VhdxError('VHDX_UNSUPPORTED', `${path}: unknown parent locator type ${type}`, { path })
  }
  const entryCount = item.readUInt16LE(18)
  const locator: Record<string, string> = {}
  for (let i = 0; i < entryCount; i++) {
    const offset = 20 + i * 12
    const keyOffset = item.readUInt32LE(offset)
    const valueOffset = item.readUInt32LE(offset + 4)
    const key = item.toString('utf16le', keyOffset, keyOffset + item.readUInt16LE(offset + 8))
    locator[key] = item.toString('utf16le', valueOffset, valueOffset + item.readUInt16LE(offset + 10))
  }
  return locator
}

/**
 * @param region the whole metadata region: a table of 64 KiB, then the items
 */
export function parseMetadata(region: Buffer, path: string): VhdxMetadata {
  if (region.toString('latin1', 0, 8) !== 'metadata') {
    throw new VhdxError('VHDX_INVALID', `${path}: invalid metadata table`, { path })
  }
  const entryCount = region.readUInt16LE(10)
  if (entryCount > 2047) {
    throw new VhdxError('VHDX_INVALID', `${path}: invalid metadata table`, { path, entryCount })
  }
  // the virtual disk id and the physical sector size are not used
  const known = new Set([
    METADATA_FILE_PARAMETERS,
    METADATA_VIRTUAL_DISK_SIZE,
    METADATA_VIRTUAL_DISK_ID,
    METADATA_LOGICAL_SECTOR_SIZE,
    METADATA_PHYSICAL_SECTOR_SIZE,
    METADATA_PARENT_LOCATOR,
  ])
  const entries = new Map<string, MetadataEntry>()
  for (let i = 0; i < entryCount; i++) {
    const offset = 32 + i * 32
    const guid = readGuid(region, offset)
    const isRequired = (region.readUInt32LE(offset + 24) & 4) !== 0
    if (known.has(guid)) {
      entries.set(guid, { offset: region.readUInt32LE(offset + 16), length: region.readUInt32LE(offset + 20) })
    } else if (isRequired) {
      throw new VhdxError('VHDX_UNSUPPORTED', `${path}: unknown required metadata item ${guid}`, { path, item: guid })
    }
  }
  const getItem = (guid: string, name: string, minLength: number): Buffer => {
    const entry = entries.get(guid)
    if (entry === undefined || entry.length < minLength || entry.offset + entry.length > region.length) {
      throw new VhdxError('VHDX_INVALID', `${path}: missing or invalid metadata item ${name}`, { path })
    }
    return region.subarray(entry.offset, entry.offset + entry.length)
  }

  const fileParameters = getItem(METADATA_FILE_PARAMETERS, 'file parameters', 8)
  const blockSize = fileParameters.readUInt32LE(0)
  const flags = fileParameters.readUInt32LE(4)
  const metadata: VhdxMetadata = {
    blockSize,
    hasParent: (flags & 2) !== 0,
    virtualSize: readSafeUInt64(getItem(METADATA_VIRTUAL_DISK_SIZE, 'virtual disk size', 8), 0, path),
    logicalSectorSize: getItem(METADATA_LOGICAL_SECTOR_SIZE, 'logical sector size', 4).readUInt32LE(0),
  }
  if (metadata.hasParent) {
    metadata.parentLocator = parseParentLocator(getItem(METADATA_PARENT_LOCATOR, 'parent locator', 20), path)
  }

  const { logicalSectorSize, virtualSize } = metadata
  const isPowerOfTwo = (blockSize & (blockSize - 1)) === 0
  if (blockSize < MiB || blockSize > 256 * MiB || !isPowerOfTwo) {
    throw new VhdxError('VHDX_INVALID', `${path}: invalid block size ${blockSize}`, { path, blockSize })
  }
  if (logicalSectorSize !== 512 && logicalSectorSize !== 4096) {
    throw new VhdxError('VHDX_INVALID', `${path}: invalid logical sector size ${logicalSectorSize}`, { path })
  }
  // the virtual size is a multiple of the sector size, not of the block size: the last block can be partial
  if (virtualSize === 0 || virtualSize % logicalSectorSize !== 0) {
    throw new VhdxError('VHDX_INVALID', `${path}: invalid virtual size ${virtualSize}`, { path, virtualSize })
  }
  return metadata
}
