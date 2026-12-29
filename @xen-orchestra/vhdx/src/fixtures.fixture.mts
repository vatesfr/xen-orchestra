// Helpers to test against the files generated on a Hyper-V host by fixtures/generate-fixtures.ps1

import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { open, readdir, type FileHandle } from 'node:fs/promises'
import { join, posix } from 'node:path'
import { gunzipSync } from 'node:zlib'
import type { RandomAccessDisk } from '@xen-orchestra/disk-transform'

import type { VhdxFileAccessor } from './VhdxAccessor.mjs'

export interface FixtureOperation {
  op: 'write' | 'trim'
  /** in logical sectors */
  lba: number
  count: number
  /** a write: one sector out of `every` contains the pattern, the other ones are zeros */
  every?: number
}

export interface FixtureFile {
  file: string
  parent: string | null
  /** identifies the file in the sectors written into it */
  tag: number
  /** applied to this file, in this order, after its creation from its parent */
  ops: FixtureOperation[]
  vhdType: 'Dynamic' | 'Differencing' | 'Fixed'
  virtualSize: number
  /** 0 for a fixed disk */
  blockSize: number
  logicalSectorSize: number
  chunkSize: number
  /** by chunk index, of the chunks that are not full of zeros when Windows reads the file as the leaf of its chain */
  sha256: Record<string, string>
}

export function loadManifest(directory: string): Map<string, FixtureFile> {
  const { files } = JSON.parse(readFileSync(join(directory, 'manifest.json'), 'utf8')) as { files: FixtureFile[] }
  return new Map(files.map(file => [file.file, file]))
}

/** the chain ending at this file, root first */
export function getFixtureChain(files: Map<string, FixtureFile>, leaf: string): FixtureFile[] {
  const chain: FixtureFile[] = []
  let name: string | null = leaf
  while (name !== null) {
    const file = files.get(name)
    assert.ok(file, `${name} is not in the manifest`)
    chain.unshift(file)
    name = file.parent
  }
  return chain
}

export function hasTrim(chain: FixtureFile[]): boolean {
  return chain.some(file => file.ops.some(({ op }) => op === 'trim'))
}

/**
 * The content of a range of a virtual disk, computed from the operations made on the files of its chain
 * (no trim: what is read after one is not defined), `undefined` when nothing has been written in the range.
 * The range must be aligned on the sector size.
 */
export function computeContent(chain: FixtureFile[], offset: number, length: number): Buffer | undefined {
  const sectorSize = chain[0].logicalSectorSize
  let data: Buffer | undefined
  const pattern = Buffer.alloc(8)
  for (const { ops, tag } of chain) {
    for (const { op, lba: firstLba, count, every = 1 } of ops) {
      assert.equal(op, 'write')
      const start = Math.max(firstLba, offset / sectorSize)
      const end = Math.min(firstLba + count, (offset + length) / sectorSize)
      for (let lba = start; lba < end; lba++) {
        data ??= Buffer.alloc(length)
        const sector = data.subarray(lba * sectorSize - offset, (lba + 1) * sectorSize - offset)
        if ((lba - firstLba) % every === 0) {
          pattern.writeUInt32LE(lba, 0)
          pattern.set([tag, 0x58, 0x4f, 0x5a], 4)
          sector.fill(pattern)
        } else {
          sector.fill(0)
        }
      }
    }
  }
  return data
}

/** the content of a block of the disk, limited to the virtual size, `undefined` when the block is not present */
export async function readContent(disk: RandomAccessDisk, index: number): Promise<Buffer | undefined> {
  if (!disk.hasBlock(index)) {
    return undefined
  }
  const blockSize = disk.getBlockSize()
  const { data } = await disk.readBlock(index)
  assert.equal(data.length, blockSize)
  return data.subarray(0, Math.min(blockSize, disk.getVirtualSize() - index * blockSize))
}

/** a block that is not present, or a range where nothing has been written, is the same as zeros */
export function isSameContent(a: Buffer | undefined, b: Buffer | undefined): boolean {
  const isZero = (data: Buffer | undefined) => data === undefined || data.every(byte => byte === 0)
  return a !== undefined && b !== undefined ? a.equals(b) : isZero(a) && isZero(b)
}

/** `undefined` for zeros */
export function hashContent(data: Buffer | undefined): string | undefined {
  return data === undefined || data.every(byte => byte === 0)
    ? undefined
    : createHash('sha256').update(data).digest('hex')
}

/**
 * Checks a disk with the block size of the chunks hashed on Windows
 */
export async function assertSameAsWindows(disk: RandomAccessDisk, file: FixtureFile): Promise<void> {
  assert.equal(disk.getBlockSize(), file.chunkSize)
  assert.equal(disk.getVirtualSize(), file.virtualSize)
  const chunkCount = Math.ceil(file.virtualSize / file.chunkSize)
  for (let index = 0; index < chunkCount; index++) {
    assert.equal(hashContent(await readContent(disk, index)), file.sha256[index], `chunk ${index} of ${file.file}`)
  }
}

/**
 * Checks a disk against the operations made on the files of its chain
 */
export async function assertSameAsWritten(disk: RandomAccessDisk, chain: FixtureFile[]): Promise<void> {
  const blockSize = disk.getBlockSize()
  const virtualSize = disk.getVirtualSize()
  const blockCount = Math.ceil(virtualSize / blockSize)
  for (let index = 0; index < blockCount; index++) {
    const expected = computeContent(chain, index * blockSize, Math.min(blockSize, virtualSize - index * blockSize))
    assert.ok(
      isSameContent(await readContent(disk, index), expected),
      `block ${index} of ${blockSize} bytes of ${chain.at(-1)?.file}`
    )
  }
  assert.equal(disk.hasBlock(blockCount), false)
}

/**
 * The files of a directory, in memory: `<name>.gz` is exposed as `<name>`, other files can be added
 */
export class GzipMemoryAccessor implements VhdxFileAccessor {
  readonly #directory: string
  readonly #files = new Map<string, Buffer>()
  readonly descriptors = new Map<number, Buffer>()
  readonly #paths = new Map<number, string>()
  /** bytes asked by path, as it has been opened */
  readonly bytesRead = new Map<string, number>()
  #lastDescriptor = 0

  constructor(directory: string) {
    this.#directory = directory
  }

  getFile(name: string): Buffer {
    let file = this.#files.get(name)
    if (file === undefined) {
      file = gunzipSync(readFileSync(join(this.#directory, name + '.gz')))
      this.#files.set(name, file)
    }
    return file
  }

  /** adds or replaces a file */
  setFile(name: string, content: Buffer): void {
    this.#files.set(name, content)
  }

  async list(path: string): Promise<string[]> {
    const bundled = readdirSync(this.#directory)
      .filter(name => name.endsWith('.gz'))
      .map(name => name.slice(0, -'.gz'.length))
    const paths = new Set([...bundled, ...this.#files.keys()])
    return [...paths].filter(file => posix.dirname(file) === posix.normalize(path)).map(file => posix.basename(file))
  }

  async openFile(path: string): Promise<number> {
    const descriptor = ++this.#lastDescriptor
    this.descriptors.set(descriptor, this.getFile(path))
    this.#paths.set(descriptor, path)
    return descriptor
  }

  async closeFile(descriptor: number): Promise<void> {
    assert.ok(this.descriptors.delete(descriptor), 'closing a file that is not opened')
  }

  async read(
    file: string | number,
    buffer: Buffer | DataView,
    position: number
  ): Promise<{ bytesRead: number; buffer: Buffer | DataView }> {
    assert.ok(typeof file === 'number' && Buffer.isBuffer(buffer))
    const content = this.descriptors.get(file)
    assert.ok(content, 'reading a file that is not opened')
    const path = this.#paths.get(file) ?? ''
    this.bytesRead.set(path, (this.bytesRead.get(path) ?? 0) + buffer.length)
    return { bytesRead: content.copy(buffer, 0, position, position + buffer.length), buffer }
  }
}

/**
 * The files of a local directory
 */
export class LocalAccessor implements VhdxFileAccessor {
  readonly #directory: string
  readonly #handles = new Map<number, FileHandle>()
  readonly #paths = new Map<number, string>()
  /** bytes asked by path, as it has been opened */
  readonly bytesRead = new Map<string, number>()

  constructor(directory: string) {
    this.#directory = directory
  }

  list(path: string): Promise<string[]> {
    return readdir(join(this.#directory, path))
  }

  async openFile(path: string): Promise<number> {
    const handle = await open(join(this.#directory, path), 'r')
    this.#handles.set(handle.fd, handle)
    this.#paths.set(handle.fd, path)
    return handle.fd
  }

  async closeFile(descriptor: number): Promise<void> {
    await this.#handles.get(descriptor)?.close()
    this.#handles.delete(descriptor)
  }

  async read(
    file: string | number,
    buffer: Buffer | DataView,
    position: number
  ): Promise<{ bytesRead: number; buffer: Buffer | DataView }> {
    assert.ok(typeof file === 'number' && Buffer.isBuffer(buffer))
    const handle = this.#handles.get(file)
    assert.ok(handle, 'reading a file that is not opened')
    const path = this.#paths.get(file) ?? ''
    this.bytesRead.set(path, (this.bytesRead.get(path) ?? 0) + buffer.length)
    let bytesRead = 0
    while (bytesRead < buffer.length) {
      const result = await handle.read(buffer, bytesRead, buffer.length - bytesRead, position + bytesRead)
      if (result.bytesRead === 0) {
        break
      }
      bytesRead += result.bytesRead
    }
    return { bytesRead, buffer }
  }
}
