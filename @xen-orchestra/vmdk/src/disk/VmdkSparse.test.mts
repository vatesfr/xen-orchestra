import { describe, test } from 'node:test'
import { strict as assert } from 'node:assert'
import { randomBytes } from 'node:crypto'
import { DiskLargerBlock, type RandomAccessDisk } from '@xen-orchestra/disk-transform'

import {
  GRAIN_TABLE_ENTRY_SIZE,
  MARKER_EOS,
  MAX_GRAIN_TABLES_SIZE,
  roundToSector,
  SECTOR_SIZE,
} from '../_constants.mjs'
import { unpackSparseHeader } from '../_header.mjs'
import {
  buildSparseVmdk,
  createDescriptor,
  createMarker,
  getEntryOffset,
  MemoryAccessor,
  type SparseVmdk,
} from '../_sparse.fixtures.mjs'
import { toVmdkStream, type VmdkLayout } from '../index.mjs'
import { VmdkSparse } from './VmdkSparse.mjs'

const GRAIN_SECTORS = 128
const GRAIN_SIZE = GRAIN_SECTORS * SECTOR_SIZE
const MiB = 1024 * 1024

const VARIANTS = [
  { name: 'monolithicSparse', compressed: false, tablesAtEnd: false },
  { name: 'monolithicSparse, tables at the end', compressed: false, tablesAtEnd: true },
  { name: 'streamOptimized, tables at the start', compressed: true, tablesAtEnd: false },
  { name: 'streamOptimized with a footer', compressed: true, tablesAtEnd: true },
]

/** half of it can be compressed */
const createGrain = (size = GRAIN_SIZE) => {
  const data = Buffer.alloc(size, 0x42)
  randomBytes(size / 2).copy(data)
  return data
}

const createDisk = (file: Buffer) => {
  const accessor = new MemoryAccessor({ 'disk.vmdk': file })
  return { accessor, disk: new VmdkSparse(accessor, 'disk.vmdk') }
}

async function open(file: Buffer) {
  const result = createDisk(file)
  await result.disk.init()
  return result
}

async function assertInitFails(file: Buffer, expected: RegExp) {
  const { accessor, disk } = createDisk(file)
  await assert.rejects(disk.init(), expected)
  await disk.close()
  assert.equal(accessor.nbClosed, 1)
}

async function readAll(disk: RandomAccessDisk): Promise<Buffer> {
  const blockSize = disk.getBlockSize()
  const nbBlocks = Math.ceil(disk.getVirtualSize() / blockSize)
  const content = Buffer.alloc(nbBlocks * blockSize)
  for (const index of disk.getBlockIndexes()) {
    const block = await disk.readBlock(index)
    assert.equal(block.index, index)
    assert.equal(block.data.length, blockSize)
    block.data.copy(content, index * blockSize)
  }
  return content.subarray(0, disk.getVirtualSize())
}

/** 4 grains, only the first and the third are allocated, and the third comes first in the file */
const buildSmall = (options: Partial<Parameters<typeof buildSparseVmdk>[0]> = {}) => {
  const first = createGrain()
  const third = createGrain()
  const vmdk = buildSparseVmdk({
    capacitySectors: 4 * GRAIN_SECTORS,
    grains: new Map([
      [2, third],
      [0, first],
    ]),
    ...options,
  })
  return { ...vmdk, first, third }
}

describe('VmdkSparse', () => {
  test('the builder of the tests makes a valid header', () => {
    const { file, directoryOffset } = buildSmall()
    const header = unpackSparseHeader(file)
    assert.equal(header.capacitySectors, 4 * GRAIN_SECTORS)
    assert.equal(header.grainDirectoryOffsetSectors * SECTOR_SIZE, directoryOffset)
  })

  for (const { name, ...variant } of VARIANTS) {
    describe(name, () => {
      test('describes the disk and lists the allocated blocks', async () => {
        const { disk } = await open(buildSmall(variant).file)
        assert.equal(disk.getVirtualSize(), 4 * GRAIN_SIZE)
        assert.equal(disk.getBlockSize(), GRAIN_SIZE)
        assert.equal(disk.isDifferencing(), false)
        assert.deepEqual(disk.getBlockIndexes(), [0, 2], 'in the order of the disk, not of the file')
        assert.equal(disk.getBlockIndexesCount(), 2)
        assert.deepEqual(
          [-1, 0, 1, 2, 3, 4, 512, 0.5].map(index => disk.hasBlock(index)),
          [false, true, false, true, false, false, false, false]
        )
      })

      test('reads the blocks in any order, even at the same time', async () => {
        const { file, first, third } = buildSmall(variant)
        const { disk } = await open(file)
        const blocks = await Promise.all([2, 0, 2, 0].map(index => disk.readBlock(index)))
        for (const { index, data } of blocks) {
          assert.ok(data.equals(index === 0 ? first : third), `block ${index}`)
        }
      })

      test('refuses to read an absent block', async () => {
        const { disk } = await open(buildSmall(variant).file)
        for (const index of [1, 4, -1]) {
          await assert.rejects(disk.readBlock(index), new RegExp(`index:${index}$`))
        }
      })

      test('pads the last block, even when it is shorter in the file', async () => {
        const capacitySectors = GRAIN_SECTORS + 5
        const last = createGrain(5 * SECTOR_SIZE)
        const { file } = buildSparseVmdk({ capacitySectors, grains: new Map([[1, last]]), ...variant })
        const { disk } = await open(file)
        assert.equal(disk.getVirtualSize(), capacitySectors * SECTOR_SIZE)
        const { data } = await disk.readBlock(1)
        assert.ok(data.equals(Buffer.concat([last, Buffer.alloc(GRAIN_SIZE - last.length)])))
      })

      test('does not return what is after the end of the disk', async () => {
        const last = createGrain()
        const { file } = buildSparseVmdk({
          capacitySectors: GRAIN_SECTORS + 5,
          grains: new Map([[1, last]]),
          ...variant,
        })
        const { disk } = await open(file)
        const { data } = await disk.readBlock(1)
        const usedSize = 5 * SECTOR_SIZE
        assert.ok(data.subarray(0, usedSize).equals(last.subarray(0, usedSize)))
        assert.ok(data.subarray(usedSize).equals(Buffer.alloc(GRAIN_SIZE - usedSize)))
      })

      test('a zeroed block is present and full of zeros', async () => {
        const { file } = buildSparseVmdk({
          capacitySectors: 4 * GRAIN_SECTORS,
          grains: new Map([[3, 'zeroed']]),
          ...variant,
        })
        const { disk } = await open(file)
        assert.deepEqual(disk.getBlockIndexes(), [3])
        assert.ok((await disk.readBlock(3)).data.equals(Buffer.alloc(GRAIN_SIZE)))
      })

      test('refuses a table outside of the file or inside the header', async () => {
        for (const sector of [1, 0xfffffff0]) {
          const { file, directoryOffset } = buildSmall(variant)
          file.writeUInt32LE(sector, directoryOffset)
          await assertInitFails(file, new RegExp(`grain table 0 .*${sector}`))
        }
      })

      test('refuses a block outside of the file or inside the header', async () => {
        // 1 only means zeroed with a flag, which these files don't have
        for (const sector of [1, 0xfffffff0]) {
          const { file, tableOffsets } = buildSmall(variant)
          file.writeUInt32LE(sector, getEntryOffset(tableOffsets, 2))
          const { disk } = await open(file)
          assert.equal(disk.hasBlock(2), true)
          await assert.rejects(disk.readBlock(2), new RegExp(`block 2 .*sector ${sector}`))
        }
      })

      test('refuses an incomplete read of the accessor', async () => {
        const { accessor, disk } = await open(buildSmall(variant).file)
        accessor.maxBytesRead = 500
        await assert.rejects(disk.readBlock(0), /block 0 .*got 500/)
      })

      test('can be regrouped in blocks of 2MiB', async () => {
        const grains = new Map([3, 31, 32, 70].map(index => [index, createGrain()]))
        const { file } = buildSparseVmdk({ capacitySectors: 80 * GRAIN_SECTORS, grains, ...variant })
        const { disk } = await open(file)
        const larger = new DiskLargerBlock(disk, 2 * MiB)
        assert.ok((await readAll(larger)).equals(await readAll(disk)))
      })
    })
  }

  describe('files exported by XO', () => {
    for (const layout of ['streaming', 'withLength'] as VmdkLayout[]) {
      test(`${layout} layout`, async () => {
        const grains = new Map([0, 5, 511, 512, 700].map(index => [index, createGrain()]))
        const { disk: source } = await open(buildSparseVmdk({ capacitySectors: 1000 * GRAIN_SECTORS, grains }).file)
        const expected = await readAll(source)
        const chunks: Buffer[] = []
        for await (const chunk of await toVmdkStream(source, { layout })) {
          chunks.push(chunk)
        }
        const { disk } = await open(Buffer.concat(chunks))
        assert.deepEqual(disk.getBlockIndexes(), [...grains.keys()])
        assert.ok((await readAll(disk)).equals(expected))
      })
    }
  })

  describe('other grain sizes', () => {
    for (const grainSizeSectors of [8, 4096]) {
      for (const compressed of [false, true]) {
        test(`${grainSizeSectors} sectors, ${compressed ? 'compressed' : 'not compressed'}`, async () => {
          const data = createGrain(grainSizeSectors * SECTOR_SIZE)
          const { file } = buildSparseVmdk({
            capacitySectors: 600 * grainSizeSectors,
            compressed,
            grains: new Map([[599, data]]),
            grainSizeSectors,
          })
          const { disk } = await open(file)
          assert.equal(disk.getBlockSize(), data.length)
          assert.deepEqual(disk.getBlockIndexes(), [599])
          assert.ok((await disk.readBlock(599)).data.equals(data))
        })
      }
    }
  })

  describe('footer', () => {
    const expected = /truncated or corrupted/
    const buildWithFooter = () => buildSmall({ compressed: true, tablesAtEnd: true })

    test('refuses a truncated file', async () => {
      const { file } = buildWithFooter()
      for (const size of [file.length - 1, file.length - SECTOR_SIZE, file.length - 3 * SECTOR_SIZE, SECTOR_SIZE]) {
        await assertInitFails(file.subarray(0, size), expected)
      }
    })

    test('refuses a wrong marker', async () => {
      for (const sectorsFromEnd of [3, 1]) {
        const { file } = buildWithFooter()
        createMarker(MARKER_EOS + 1).copy(file, file.length - sectorsFromEnd * SECTOR_SIZE)
        await assertInitFails(file, expected)
      }
    })

    test('refuses a footer without a header', async () => {
      const { file, headerOffset } = buildWithFooter()
      file.fill(0, headerOffset, headerOffset + SECTOR_SIZE)
      await assertInitFails(file, expected)
    })
  })

  describe('deltas', () => {
    const build = (descriptor: Partial<Parameters<typeof createDescriptor>[0]>) => {
      const capacitySectors = 4 * GRAIN_SECTORS
      return buildSmall({ descriptor: createDescriptor({ capacitySectors, ...descriptor }) }).file
    }

    test('only has its own blocks and says that it has a parent', async () => {
      const { disk } = await open(build({ parentCid: '9c1c0a5e', parentFileNameHint: 'base.vmdk' }))
      assert.equal(disk.isDifferencing(), true)
      assert.deepEqual(disk.getBlockIndexes(), [0, 2])
      assert.equal(disk.hasBlock(1), false)
    })

    test('opening the parent fails and names it', async () => {
      const { disk } = await open(build({ parentCid: '9c1c0a5e', parentFileNameHint: 'base.vmdk' }))
      await assert.rejects(disk.openParent(), /chains .*not supported.*base\.vmdk/)
    })

    test('only one of the two properties is needed', async () => {
      assert.equal((await open(build({ parentCid: '9c1c0a5e' }))).disk.isDifferencing(), true)
      assert.equal((await open(build({ parentFileNameHint: 'base.vmdk' }))).disk.isDifferencing(), true)
      assert.equal((await open(build({ parentCid: 'FFFFFFFF' }))).disk.isDifferencing(), false)
    })
  })

  describe('descriptor', () => {
    const capacitySectors = 4 * GRAIN_SECTORS

    test('refuses a split disk', async () => {
      const extents = ['RW 256 SPARSE "disk-s001.vmdk"', 'RW 256 SPARSE "disk-s002.vmdk"']
      const { file } = buildSmall({ descriptor: createDescriptor({ capacitySectors, extents }) })
      await assertInitFails(file, /split disks are not supported/)
    })

    test('refuses an extent without a descriptor', async () => {
      await assertInitFails(buildSmall({ descriptor: '' }).file, /split disks are not supported/)
      const { file } = buildSmall()
      file.writeBigInt64LE(0n, 28)
      file.writeBigInt64LE(0n, 36)
      await assertInitFails(file, /split disks are not supported/)
    })

    test('refuses a descriptor outside of the file or too big', async () => {
      const { file } = buildSmall()
      file.writeBigInt64LE(BigInt(file.length), 28)
      await assertInitFails(file, /descriptor/)
      const { file: other } = buildSmall()
      other.writeBigInt64LE(BigInt(4096), 36)
      await assertInitFails(other, /descriptor/)
    })
  })

  test('reads a compressed block whose length includes the padding', async () => {
    const { file, grainOffsets, third } = buildSmall({ compressed: true })
    const offset = grainOffsets.get(2)!
    const length = file.readUInt32LE(offset + 8)
    file.writeUInt32LE(roundToSector(12 + length) - 12, offset + 8)
    const { disk } = await open(file)
    assert.ok((await disk.readBlock(2)).data.equals(third))
  })

  describe('corrupted compressed blocks', () => {
    const alter = async (change: (vmdk: SparseVmdk, grainOffset: number) => void) => {
      const vmdk = buildSmall({ compressed: true })
      change(vmdk, vmdk.grainOffsets.get(2)!)
      return (await open(vmdk.file)).disk
    }

    test('data of another block', async () => {
      const disk = await alter(({ file, grainOffsets, tableOffsets }) =>
        file.writeUInt32LE(grainOffsets.get(0)! / SECTOR_SIZE, getEntryOffset(tableOffsets, 2))
      )
      await assert.rejects(disk.readBlock(2), /block 2 .*sector 0 .*sector 256/)
    })

    test('impossible compressed length', async () => {
      for (const length of [0, 2 * GRAIN_SIZE + 1, 0xffffffff]) {
        const disk = await alter(({ file }, offset) => file.writeUInt32LE(length, offset + 8))
        await assert.rejects(disk.readBlock(2), new RegExp(`block 2 .*length.* ${length}$`))
      }
    })

    test('data that cannot be decompressed', async () => {
      const disk = await alter(({ file }, offset) => file.fill(0xff, offset + 12, offset + 600))
      await assert.rejects(disk.readBlock(2), /block 2 .*invalid deflate data/)
      assert.ok(await disk.readBlock(0), 'the other blocks can still be read')
    })

    test('data larger than a block', async () => {
      const { file } = buildSparseVmdk({
        capacitySectors: 4 * GRAIN_SECTORS,
        compressed: true,
        grains: new Map([[1, createGrain(2 * GRAIN_SIZE)]]),
      })
      const { disk } = await open(file)
      await assert.rejects(disk.readBlock(1), /block 1 .*length|block 1 .*more than/)
    })

    test('short data in the middle of the disk', async () => {
      const { file } = buildSparseVmdk({
        capacitySectors: 4 * GRAIN_SECTORS,
        compressed: true,
        grains: new Map([[1, createGrain(GRAIN_SIZE / 2)]]),
      })
      const { disk } = await open(file)
      await assert.rejects(disk.readBlock(1), /block 1 .*expected 65536 bytes, got 32768/)
    })
  })

  test('refuses a block cut by the end of the file', async () => {
    for (const compressed of [false, true]) {
      const { file } = buildSmall({ compressed })
      const { disk } = await open(file.subarray(0, file.length - 2 * SECTOR_SIZE))
      await assert.rejects(disk.readBlock(0), /block 0 .*past the end of the file/)
      assert.ok(await disk.readBlock(2))
    }
  })

  describe('grain tables', () => {
    const NB_TABLES = 600
    const capacitySectors = NB_TABLES * 512 * GRAIN_SECTORS
    const LAST = NB_TABLES * 512 - 1
    const grains = new Map([0, 1000, LAST].map(index => [index, createGrain()]))

    test('the ones that follow each other are read together', async () => {
      const { file, tableOffsets } = buildSparseVmdk({ capacitySectors, grains })
      const { accessor, disk } = await open(file)
      const reads = accessor.reads.filter(({ position }) => position >= tableOffsets[0])
      assert.deepEqual(
        reads.map(({ length }) => length),
        [MiB, (NB_TABLES - 512) * 2048]
      )
      assert.deepEqual(disk.getBlockIndexes(), [0, 1000, LAST])
      assert.equal(disk.getBlockIndexesCount(), 3)
    })

    test('the other ones are read one by one', async () => {
      const { file, tableOffsets } = buildSparseVmdk({ capacitySectors, grains, tableGapSectors: 1 })
      const { accessor, disk } = await open(file)
      assert.equal(accessor.reads.filter(({ position }) => position >= tableOffsets[0]).length, NB_TABLES)
      assert.deepEqual(disk.getBlockIndexes(), [0, 1000, LAST])
      for (const [index, data] of grains) {
        assert.ok((await disk.readBlock(index)).data.equals(data))
      }
    })

    test('the missing ones are not read', async () => {
      const { file, directoryOffset } = buildSparseVmdk({ capacitySectors, grains })
      for (let i = 2; i < NB_TABLES - 1; i++) {
        file.writeUInt32LE(0, directoryOffset + i * GRAIN_TABLE_ENTRY_SIZE)
      }
      const { disk } = await open(file)
      assert.deepEqual(disk.getBlockIndexes(), [0, 1000, LAST])
      assert.equal(disk.hasBlock(2 * 512), false)
    })

    test('refuses more tables than the file can hold', async () => {
      // the same table many times: a small file would otherwise use a lot of memory
      const { file, directoryOffset, tableOffsets } = buildSmall({ capacitySectors })
      for (let i = 0; i < NB_TABLES; i++) {
        file.writeUInt32LE(tableOffsets[0] / SECTOR_SIZE, directoryOffset + i * GRAIN_TABLE_ENTRY_SIZE)
      }
      const truncated = file.subarray(0, tableOffsets[0] + 10 * 2048)
      await assertInitFails(truncated, /600 grain tables/)
    })

    test('refuses tables that would use too much memory', async () => {
      // the same table many times, in a file that claims to be larger: the test itself stays small
      const { file, tableOffsets } = buildSmall()
      const nbTables = MAX_GRAIN_TABLES_SIZE / 2048 + 1
      const directory = Buffer.alloc(roundToSector(nbTables * GRAIN_TABLE_ENTRY_SIZE))
      for (let i = 0; i < nbTables; i++) {
        directory.writeUInt32LE(tableOffsets[0] / SECTOR_SIZE, i * GRAIN_TABLE_ENTRY_SIZE)
      }
      file.writeBigInt64LE(BigInt(nbTables * 512 * GRAIN_SECTORS), 12)
      file.writeBigInt64LE(BigInt(file.length / SECTOR_SIZE), 56)
      const { accessor, disk } = createDisk(Buffer.concat([file, directory]))
      accessor.getSize = async () => 2 * MAX_GRAIN_TABLES_SIZE
      await assert.rejects(disk.init(), /grain tables .*268435456 bytes/)
    })

    test('entries after the end of the disk are ignored', async () => {
      const { file, tableOffsets } = buildSmall()
      file.writeUInt32LE(1000, getEntryOffset(tableOffsets, 4))
      const { disk } = await open(file)
      assert.deepEqual(disk.getBlockIndexes(), [0, 2])
      assert.equal(disk.getBlockIndexesCount(), 2)
      assert.equal(disk.hasBlock(4), false)
    })
  })

  describe('init and close', () => {
    test('init opens the file once', async () => {
      const { accessor, disk } = createDisk(buildSmall().file)
      await Promise.all([disk.init(), disk.init()])
      await disk.init()
      assert.equal(accessor.nbOpened, 1)
    })

    test('close closes the file once', async () => {
      const { accessor, disk } = await open(buildSmall().file)
      await Promise.all([disk.close(), disk.close()])
      await disk.close()
      assert.equal(accessor.nbClosed, 1)
    })

    test('close without init', async () => {
      const { accessor, disk } = createDisk(buildSmall().file)
      await disk.close()
      assert.equal(accessor.nbOpened, 0)
    })

    test('a disk must be initialized before it is used', async () => {
      const { disk } = createDisk(buildSmall().file)
      assert.throws(() => disk.getVirtualSize(), /init/)
      assert.throws(() => disk.hasBlock(0), /init/)
      await assert.rejects(disk.readBlock(0), /init/)
    })
  })
})
