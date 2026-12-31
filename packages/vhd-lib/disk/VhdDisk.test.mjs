import { describe, it } from 'node:test'
import assert from 'node:assert/strict'

import { RandomAccessDisk } from '@xen-orchestra/disk-transform'

import { DEFAULT_BLOCK_SIZE, FOOTER_SIZE, HEADER_SIZE, SECTOR_SIZE } from '../_constants.js'
import { DiskConsumerVhdStream } from '../disk-consumer/DiskConsumerVhdStream.mjs'
import { VhdDisk } from './VhdDisk.mjs'

const BAT_OFFSET = FOOTER_SIZE + HEADER_SIZE

// block `index` is filled with `index + 1`
class MockDisk extends RandomAccessDisk {
  #differencing
  #indexes

  constructor(indexes, { differencing = false } = {}) {
    super()
    this.#indexes = indexes
    this.#differencing = differencing
  }

  async init() {}
  async close() {}
  getVirtualSize() {
    return 4 * DEFAULT_BLOCK_SIZE
  }
  getBlockSize() {
    return DEFAULT_BLOCK_SIZE
  }
  isDifferencing() {
    return this.#differencing
  }
  getBlockIndexes() {
    return this.#indexes
  }
  hasBlock(index) {
    return this.#indexes.includes(index)
  }
  async readBlock(index) {
    return { index, data: Buffer.alloc(DEFAULT_BLOCK_SIZE, index + 1) }
  }
}

async function generateVhd(disk) {
  const { length, chunks } = await new DiskConsumerVhdStream(disk).generate()
  const buffers = []
  for await (const chunk of chunks) {
    buffers.push(chunk)
  }
  const vhd = Buffer.concat(buffers)
  assert.equal(vhd.length, length)
  return vhd
}

class MemoryAccessor {
  nbOpened = 0
  #file

  constructor(file) {
    this.#file = file
  }

  async openFile() {
    this.nbOpened++
    return 0 // a valid descriptor
  }
  async closeFile() {
    this.nbOpened--
  }
  async read(_, buffer, position) {
    return { bytesRead: this.#file.copy(buffer, 0, position), buffer }
  }
}

async function assertContent(disk, expectedIndexes) {
  const indexes = []
  for await (const { index, data } of disk.diskBlocks()) {
    indexes.push(index)
    assert.ok(data.equals(Buffer.alloc(DEFAULT_BLOCK_SIZE, index + 1)), `content of block ${index}`)
  }
  assert.deepEqual(indexes, expectedIndexes)
}

describe('VhdDisk', () => {
  it('reads the blocks of a VHD', async () => {
    const accessor = new MemoryAccessor(await generateVhd(new MockDisk([0, 2, 3])))
    const disk = new VhdDisk(accessor, 'disk.vhd')
    await disk.init()

    assert.equal(disk.getVirtualSize(), 4 * DEFAULT_BLOCK_SIZE)
    assert.equal(disk.getBlockSize(), DEFAULT_BLOCK_SIZE)
    assert.equal(disk.hasBlock(1), false)
    assert.equal(disk.hasBlock(4), false)
    await assert.rejects(disk.readBlock(1), /unallocated/)
    await assertContent(disk, [0, 2, 3])
    assert.equal(accessor.nbOpened, 0)
  })

  it('generates an ordered VHD from a VHD whose blocks are not in order', async () => {
    const ordered = await generateVhd(new MockDisk([0, 2, 3]))
    const unordered = Buffer.from(ordered)
    const fullBlockSize = SECTOR_SIZE + DEFAULT_BLOCK_SIZE
    const entry0 = ordered.readUInt32BE(BAT_OFFSET)
    const entry3 = ordered.readUInt32BE(BAT_OFFSET + 3 * 4)
    unordered.writeUInt32BE(entry3, BAT_OFFSET)
    unordered.writeUInt32BE(entry0, BAT_OFFSET + 3 * 4)
    ordered.copy(unordered, entry3 * SECTOR_SIZE, entry0 * SECTOR_SIZE, entry0 * SECTOR_SIZE + fullBlockSize)
    ordered.copy(unordered, entry0 * SECTOR_SIZE, entry3 * SECTOR_SIZE, entry3 * SECTOR_SIZE + fullBlockSize)

    const source = new VhdDisk(new MemoryAccessor(unordered), 'disk.vhd')
    await source.init()
    const generated = await generateVhd(source)

    // everything but the footers, which have a new uuid
    assert.ok(generated.subarray(FOOTER_SIZE, -FOOTER_SIZE).equals(ordered.subarray(FOOTER_SIZE, -FOOTER_SIZE)))
  })

  for (const [name, getFile, error] of [
    ['a differencing VHD', () => generateVhd(new MockDisk([0], { differencing: true })), /differencing VHD/],
    ['a file which is not a VHD', async () => Buffer.alloc(4096), /invalid footer/],
    ['a file too small to be a VHD', async () => Buffer.alloc(10), /truncated/],
  ]) {
    it(`refuses ${name} and closes it`, async () => {
      const accessor = new MemoryAccessor(await getFile())
      await assert.rejects(new VhdDisk(accessor, 'disk.vhd').init(), error)
      assert.equal(accessor.nbOpened, 0)
    })
  }

  it('fails on a truncated block', async () => {
    const vhd = await generateVhd(new MockDisk([0]))
    const disk = new VhdDisk(new MemoryAccessor(vhd.subarray(0, -FOOTER_SIZE - 1)), 'disk.vhd')
    await disk.init()
    await assert.rejects(disk.readBlock(0), /truncated/)
  })
})
