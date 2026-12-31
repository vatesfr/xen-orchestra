import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { type RandomAccessDisk, ReadAhead } from '@xen-orchestra/disk-transform'

import { crc32c } from './crc32c.mjs'
import { openVhdxDelta } from './delta.mjs'
import {
  assertSameAsWindows,
  assertSameAsWritten,
  computeContent,
  type FixtureFile,
  getFixtureChain,
  GzipMemoryAccessor,
  hasTrim,
  isSameContent,
  loadManifest,
  readContent,
} from './fixtures.fixture.mjs'
import { parseRegions, readGuid } from './format.mjs'
import { toBlockSize } from './toBlockSize.mjs'
import { VhdxAccessor } from './VhdxAccessor.mjs'
import type { VhdxDiskOptions } from './VhdxDisk.mjs'

const KiB = 1024
const MiB = 1024 * KiB
// the files have been generated on a Hyper-V host by fixtures/generate-fixtures.ps1
const FIXTURES = fileURLToPath(new URL('../fixtures/', import.meta.url))
const manifest = loadManifest(FIXTURES)
const getName = (shortName: string) => `xo-vhdx-fx-${shortName}.vhdx`
const HEADER_OFFSETS = [64 * KiB, 128 * KiB]
const HEADER_SIZE = 4 * KiB

async function open(accessor: GzipMemoryAccessor, path: string, options?: VhdxDiskOptions): Promise<VhdxAccessor> {
  const disk = new VhdxAccessor(accessor, path, options)
  await disk.init()
  return disk
}

/** a copy of a file where the structure of `size` bytes at `offset` has been modified, with a valid checksum */
function patchStructure(file: Buffer, offset: number, size: number, patch: (structure: Buffer) => void): Buffer {
  const copy = Buffer.from(file)
  const structure = copy.subarray(offset, offset + size)
  patch(structure)
  structure.writeUInt32LE(0, 4)
  structure.writeUInt32LE(crc32c(structure), 4)
  return copy
}

/**
 * Copies the files of a chain of the bundled fixtures (root first) in `directory`, all of them with the
 * DataWriteGuid of the root.
 *
 * This is what a chain written by a running VM looks like: the `.avhdx` of a checkpoint keeps the
 * DataWriteGuid of its parent, whatever is written into it (measured on Windows Server 2022). The bundled
 * fixtures can't show it: they are written from the host, through Mount-VHD, which changes the DataWriteGuid.
 */
function copyChainWithSharedDataWriteGuid(accessor: GzipMemoryAccessor, names: string[], directory: string): void {
  const getDataWriteGuid = (file: Buffer) => {
    const [first, second] = HEADER_OFFSETS.map(offset => file.subarray(offset, offset + HEADER_SIZE))
    const current = first.readBigUInt64LE(8) > second.readBigUInt64LE(8) ? first : second
    return current.subarray(32, 48)
  }
  const toParentLinkage = (dataWriteGuid: Buffer) => Buffer.from(`{${readGuid(dataWriteGuid, 0)}}`, 'utf16le')

  const [rootName, ...childNames] = names
  const root = accessor.getFile(rootName)
  accessor.setFile(`${directory}/${rootName}`, root)
  const sharedGuid = getDataWriteGuid(root)
  let originalParent = root
  for (const name of childNames) {
    const original = accessor.getFile(name)
    const child = HEADER_OFFSETS.reduce(
      (file, offset) => patchStructure(file, offset, HEADER_SIZE, header => sharedGuid.copy(header, 32)),
      original
    )
    // its parent has a new DataWriteGuid too. The parent locator is in the metadata, which have no checksum
    const parentLinkage = toParentLinkage(getDataWriteGuid(originalParent))
    const position = child.indexOf(parentLinkage)
    assert.notEqual(position, -1)
    toParentLinkage(sharedGuid).copy(child, position)
    accessor.setFile(`${directory}/${name}`, child)
    originalParent = original
  }
}

describe('a bundled file, as the leaf of its chain', () => {
  for (const file of manifest.values()) {
    // undefined: the blocks of the file
    for (const maxBlockSize of [undefined, MiB, 2 * MiB]) {
      test(`${file.file}, maxBlockSize: ${maxBlockSize}`, async () => {
        const accessor = new GzipMemoryAccessor(FIXTURES)
        const leaf = await open(accessor, file.file, { maxBlockSize })
        await leaf.init()

        assert.equal(leaf.getVirtualSize(), file.virtualSize)
        assert.equal(leaf.metadata.logicalSectorSize, file.logicalSectorSize)
        assert.equal(leaf.isDifferencing(), file.vhdType === 'Differencing')
        if (file.vhdType !== 'Fixed') {
          assert.equal(leaf.metadata.blockSize, file.blockSize)
        }
        assert.equal(leaf.getBlockSize(), Math.min(leaf.metadata.blockSize, maxBlockSize ?? Infinity))

        const chain = await leaf.openChain()
        assert.equal(chain.isDifferencing(), false)
        assert.equal(chain.getBlockSize(), leaf.getBlockSize())
        // the qcow2 consumer needs the blocks in ascending order
        const indexes = chain.getBlockIndexes()
        assert.deepEqual(
          indexes,
          [...indexes].sort((a, b) => a - b)
        )

        if (chain.getBlockSize() <= file.chunkSize) {
          await assertSameAsWindows(toBlockSize(chain, file.chunkSize), file)
        }
        const fixtureChain = getFixtureChain(manifest, file.file)
        if (!hasTrim(fixtureChain)) {
          await assertSameAsWritten(chain, fixtureChain)
          await assertSameAsWritten(toBlockSize(chain, 32 * MiB), fixtureChain)
        }

        await chain.close()
        await chain.close()
        assert.equal(accessor.descriptors.size, 0)
      })
    }
  }
})

describe('blocks of a file', () => {
  test('differencing', async () => {
    const accessor = new GzipMemoryAccessor(FIXTURES)
    // BAT: PARTIALLY_PRESENT x2, NOT_PRESENT, FULLY_PRESENT, NOT_PRESENT, PARTIALLY_PRESENT
    const disk = await open(accessor, getName('a1-diff-2m'))
    const fixtureChain = getFixtureChain(manifest, disk.path)
    const blockSize = 2 * MiB

    assert.deepEqual(disk.getBlockIndexes(), [0, 1, 3, 5])
    assert.equal(disk.hasBlock(2), false)
    assert.equal(disk.hasBlock(6), false)
    assert.equal(disk.hasBlock(-1), false)
    await assert.rejects(disk.readBlock(2), { code: 'VHDX_BLOCK_NOT_PRESENT', path: disk.path, blockIndex: 2 })

    // the sectors of a partially present block that are not in the file are read in the parent
    for (const index of [0, 1, 3]) {
      const { data } = await disk.readBlock(index)
      assert.ok(isSameContent(data, computeContent(fixtureChain, index * blockSize, blockSize)), `block ${index}`)
    }

    // the last block is partial: it is padded with zeros
    const lastLength = disk.getVirtualSize() - 5 * blockSize
    assert.equal(lastLength, 3 * 512)
    const { data } = await disk.readBlock(5)
    assert.equal(data.length, blockSize)
    assert.ok(isSameContent(data.subarray(0, lastLength), computeContent(fixtureChain, 5 * blockSize, lastLength)))
    assert.ok(data.subarray(lastLength).every(byte => byte === 0))

    await disk.close()
    assert.equal(accessor.descriptors.size, 0)
  })

  test('smaller than the payload blocks of the file', async () => {
    const accessor = new GzipMemoryAccessor(FIXTURES)
    const blockSize = 2 * MiB

    // one PARTIALLY_PRESENT payload block of 32 MiB, for a virtual size of 10 MiB and 3 sectors: only the
    // parts with a sector written in this file are blocks of the disk
    const differencing = await open(accessor, getName('a2-diff-32m'), { maxBlockSize: blockSize })
    assert.equal(differencing.metadata.blockSize, 32 * MiB)
    assert.equal(differencing.getBlockSize(), blockSize)
    assert.deepEqual(differencing.getBlockIndexes(), [0, 2, 5])
    assert.equal(differencing.hasBlock(1), false)
    assert.equal(differencing.hasBlock(6), false)
    await assert.rejects(differencing.readBlock(1), { code: 'VHDX_BLOCK_NOT_PRESENT', blockIndex: 1 })
    const fixtureChain = getFixtureChain(manifest, differencing.path)
    for (const index of [0, 2]) {
      const { data } = await differencing.readBlock(index)
      assert.ok(isSameContent(data, computeContent(fixtureChain, index * blockSize, blockSize)), `block ${index}`)
    }
    await differencing.close()

    // a FULLY_PRESENT payload block of 32 MiB then a NOT_PRESENT one, for a virtual size of 33 MiB and 4096 bytes
    const dynamic = await open(accessor, getName('b0-dyn-32m'), { maxBlockSize: blockSize })
    assert.deepEqual(
      dynamic.getBlockIndexes(),
      Array.from({ length: 16 }, (_, index) => index)
    )
    await dynamic.close()

    // nothing changes when the payload blocks are smaller than the maximum
    const smaller = await open(accessor, getName('a0-dyn-1m'), { maxBlockSize: blockSize })
    assert.equal(smaller.getBlockSize(), MiB)
    await smaller.close()
    assert.equal(accessor.descriptors.size, 0)

    for (const maxBlockSize of [MiB / 2, 3 * MiB]) {
      assert.throws(() => new VhdxAccessor(accessor, getName('a0-dyn-1m'), { maxBlockSize }), RangeError)
    }
  })

  test('more than 4 GiB', async () => {
    const accessor = new GzipMemoryAccessor(FIXTURES)
    // a sector bitmap block describes 4 GiB (with 512 bytes sectors): its entry in the BAT follows the ones of
    // the payload blocks it describes, which are 4096 blocks of 1 MiB or 2048 blocks of 2 MiB
    const dynamic = await open(accessor, getName('f0-dyn-8g'))
    assert.equal(dynamic.getBlockSize(), MiB)
    assert.deepEqual(dynamic.getBlockIndexes(), [0, 4095, 4096, 6144, 8192, 8196])
    const differencing = await open(accessor, getName('f1-diff-8g'))
    assert.equal(differencing.getBlockSize(), 2 * MiB)
    assert.deepEqual(differencing.getBlockIndexes(), [0, 2047, 2048, 2441, 3072, 4096, 4098])
    // the halves of these payload blocks with a sector in the file, which are described by three sector
    // bitmap blocks: the payload block 2441 is FULLY_PRESENT, the other ones are PARTIALLY_PRESENT
    const halves = await open(accessor, getName('f1-diff-8g'), { maxBlockSize: MiB })
    assert.deepEqual(halves.getBlockIndexes(), [0, 4095, 4096, 4882, 4883, 6144, 8192, 8196])
    await dynamic.close()
    await differencing.close()
    await halves.close()
  })

  test('trimmed', async () => {
    const accessor = new GzipMemoryAccessor(FIXTURES)
    // BAT: ZERO, FULLY_PRESENT x3
    const dynamic = await open(accessor, getName('e0-dyn-2m'))
    // BAT: NOT_PRESENT, UNMAPPED x2, PARTIALLY_PRESENT
    const differencing = await open(accessor, getName('e1-diff'))

    // a block without data is absent from a non differencing file
    assert.deepEqual(dynamic.getBlockIndexes(), [1, 2, 3])
    // it hides the data of the parent in a differencing one
    assert.deepEqual(differencing.getBlockIndexes(), [1, 2, 3])
    for (const index of [1, 2]) {
      assert.equal((await dynamic.readBlock(index)).data.readUInt32LE(0), index * 4096)
      assert.ok((await differencing.readBlock(index)).data.every(byte => byte === 0))
    }

    await dynamic.close()
    await differencing.close()
    assert.equal(accessor.descriptors.size, 0)
  })
})

describe('openVhdxDelta', () => {
  const blockSize = 2 * MiB

  /**
   * @param fixtureChain the chain of the leaf of the delta, its `newerFileCount` last files being the ones of the delta
   */
  async function assertDelta(
    delta: RandomAccessDisk,
    fixtureChain: FixtureFile[],
    newerFileCount: number,
    expectedIndexes: number[]
  ): Promise<void> {
    const baseChain = fixtureChain.slice(0, -newerFileCount)
    const virtualSize = fixtureChain[0].virtualSize
    assert.equal(delta.isDifferencing(), true)
    assert.equal(delta.getBlockSize(), blockSize)
    assert.equal(delta.getVirtualSize(), virtualSize)
    assert.deepEqual(delta.getBlockIndexes(), expectedIndexes)

    const blockCount = Math.ceil(virtualSize / blockSize)
    for (let index = 0; index < blockCount; index++) {
      const length = Math.min(blockSize, virtualSize - index * blockSize)
      const expected = computeContent(fixtureChain, index * blockSize, length)
      if (delta.hasBlock(index)) {
        // the block has the content of the whole chain, not only of the newer files
        assert.ok(isSameContent(await readContent(delta, index), expected), `block ${index}`)
      } else {
        // nothing has been written in this block since the base
        assert.ok(isSameContent(computeContent(baseChain, index * blockSize, length), expected), `block ${index}`)
      }
    }
  }

  async function getDataWriteGuid(accessor: GzipMemoryAccessor, path: string): Promise<string> {
    const disk = await open(accessor, path)
    const { dataWriteGuid } = disk.header
    await disk.close()
    return dataWriteGuid
  }

  // [leaf, base, blocks of 2 MiB with a sector written in the files newer than the base]
  const cases: Array<[string, string, number[]]> = [
    ['b2-diff-1m', 'b0-dyn-32m', [0, 1, 5, 9, 15, 16]],
    ['b2-diff-1m', 'b1-diff-2m', [0, 5, 9, 16]],
    ['b1-diff-2m', 'b0-dyn-32m', [0, 1, 9, 15, 16]],
    ['a1-diff-2m', 'a0-dyn-1m', [0, 1, 3, 5]],
    ['f1-diff-8g', 'f0-dyn-8g', [0, 2047, 2048, 2441, 3072, 4096, 4098]],
    // a2 has a single payload block of 32 MiB
    ['a2-diff-32m', 'a1-diff-2m', [0, 2, 5]],
    ['a2-diff-32m', 'a0-dyn-1m', [0, 1, 2, 3, 5]],
  ]
  for (const [leafName, baseName, expectedIndexes] of cases) {
    test(`${leafName} since ${baseName}`, async () => {
      const accessor = new GzipMemoryAccessor(FIXTURES)
      const leaf = await open(accessor, getName(leafName), { maxBlockSize: blockSize })
      const fixtureChain = getFixtureChain(manifest, leaf.path)
      const newerFileCount = fixtureChain.length - getFixtureChain(manifest, getName(baseName)).length

      const delta = await openVhdxDelta(leaf, newerFileCount, blockSize)
      await assertDelta(delta, fixtureChain, newerFileCount, expectedIndexes)

      await delta.close()
      assert.equal(accessor.descriptors.size, 0)
    })
  }

  // the base can't be looked for by its DataWriteGuid: here, the leaf has the one of the base, and a search
  // would conclude that there is nothing to transfer
  test('child with the DataWriteGuid of its parent, as written by a running VM', async () => {
    const accessor = new GzipMemoryAccessor(FIXTURES)
    const names = [getName('b0-dyn-32m'), getName('b1-diff-2m')]
    copyChainWithSharedDataWriteGuid(accessor, names, 'vm')
    const [basePath, leafPath] = names.map(name => 'vm/' + name)
    const fixtureChain = getFixtureChain(manifest, names[1])

    const leaf = await open(accessor, leafPath, { maxBlockSize: blockSize })
    assert.equal(leaf.header.dataWriteGuid, await getDataWriteGuid(accessor, basePath))
    const delta = await openVhdxDelta(leaf, 1, blockSize)
    await assertDelta(delta, fixtureChain, 1, [0, 1, 9, 15, 16])
    await delta.close()

    const chain = await (await open(accessor, leafPath, { maxBlockSize: blockSize })).openChain()
    await assertSameAsWindows(chain, fixtureChain[1])
    await assertSameAsWritten(chain, fixtureChain)
    await chain.close()
    assert.equal(accessor.descriptors.size, 0)
  })

  test('three files with the same DataWriteGuid', async () => {
    const accessor = new GzipMemoryAccessor(FIXTURES)
    const names = [getName('b0-dyn-32m'), getName('b1-diff-2m'), getName('b2-diff-1m')]
    copyChainWithSharedDataWriteGuid(accessor, names, 'vm')
    const paths = names.map(name => 'vm/' + name)
    const fixtureChain = getFixtureChain(manifest, names[2])
    const dataWriteGuids = await Promise.all(paths.map(path => getDataWriteGuid(accessor, path)))
    assert.deepEqual(dataWriteGuids, [dataWriteGuids[0], dataWriteGuids[0], dataWriteGuids[0]])

    const expectedIndexes = [
      [0, 5, 9, 16],
      [0, 1, 5, 9, 15, 16],
    ]
    for (const newerFileCount of [1, 2]) {
      const leaf = await open(accessor, paths[2], { maxBlockSize: blockSize })
      const delta = await openVhdxDelta(leaf, newerFileCount, blockSize)
      await assertDelta(delta, fixtureChain, newerFileCount, expectedIndexes[newerFileCount - 1])
      await delta.close()
    }

    const chain = toBlockSize(
      await (await open(accessor, paths[2], { maxBlockSize: blockSize })).openChain(),
      blockSize
    )
    await assertSameAsWindows(chain, fixtureChain[2])
    await chain.close()
    assert.equal(accessor.descriptors.size, 0)
  })

  test('newer file without any block', async () => {
    const accessor = new GzipMemoryAccessor(FIXTURES)
    const names = [getName('b0-dyn-32m'), getName('b1-diff-2m')]
    accessor.setFile('empty/' + names[0], accessor.getFile(names[0]))
    // the BAT has no checksum: every block becomes NOT_PRESENT
    const child = Buffer.from(accessor.getFile(names[1]))
    const { bat } = parseRegions(child, names[1])
    child.fill(0, bat.offset, bat.offset + bat.length)
    accessor.setFile('empty/' + names[1], child)

    const leaf = await open(accessor, 'empty/' + names[1], { maxBlockSize: blockSize })
    const delta = await openVhdxDelta(leaf, 1, blockSize)
    assert.equal(delta.isDifferencing(), true)
    assert.equal(delta.getVirtualSize(), leaf.getVirtualSize())
    assert.deepEqual(delta.getBlockIndexes(), [])
    // consumed like any other disk
    for await (const { index } of delta.diskBlocks()) {
      assert.fail(`unexpected block ${index}`)
    }
    assert.equal(accessor.descriptors.size, 0)
  })

  test('chain too short', async () => {
    const accessor = new GzipMemoryAccessor(FIXTURES)
    const leaf = await open(accessor, getName('a2-diff-32m'), { maxBlockSize: blockSize })
    await assert.rejects(openVhdxDelta(leaf, 3, blockSize), { code: 'VHDX_BASE_NOT_FOUND', newerFileCount: 3 })
    await leaf.close()
    const root = await open(accessor, getName('a0-dyn-1m'))
    await assert.rejects(openVhdxDelta(root, 1, blockSize), { code: 'VHDX_BASE_NOT_FOUND', path: root.path })
    await root.close()
    assert.equal(accessor.descriptors.size, 0)
  })

  test('invalid number of newer files', async () => {
    const accessor = new GzipMemoryAccessor(FIXTURES)
    const leaf = await open(accessor, getName('a2-diff-32m'), { maxBlockSize: blockSize })
    for (const newerFileCount of [0, -1, 1.5, NaN]) {
      await assert.rejects(openVhdxDelta(leaf, newerFileCount, blockSize), RangeError)
    }
    await leaf.close()
    assert.equal(accessor.descriptors.size, 0)
  })
})

describe('volume read in the files', () => {
  const blockSize = 2 * MiB
  // the headers, the metadata and the BAT of a file
  const OPEN_COST = 2 * MiB
  // the block, and its part of the sector bitmap
  const BLOCK_COST = blockSize + 4 * KiB
  const baseName = getName('b0-dyn-32m')
  const childName = getName('b1-diff-2m')

  async function readAll(disk: RandomAccessDisk, withReadAhead: boolean): Promise<number> {
    let blockCount = 0
    // more concurrent reads than what ReadAhead does by default on a disk with few blocks
    const source = withReadAhead ? new ReadAhead(disk, { maxNumber: 10, maxPercent: 100 }) : disk
    for await (const { data } of source.diskBlocks()) {
      assert.equal(data.length, blockSize)
      blockCount++
    }
    return blockCount
  }

  for (const withReadAhead of [false, true]) {
    const suffix = withReadAhead ? ', with ReadAhead' : ''

    test(`delta of a child with 2 MiB blocks on a base with 32 MiB blocks${suffix}`, async () => {
      const accessor = new GzipMemoryAccessor(FIXTURES)
      const child = await open(accessor, childName, { maxBlockSize: blockSize })
      const blockCount = await readAll(await openVhdxDelta(child, 1, blockSize), withReadAhead)
      assert.equal(blockCount, 5)
      // not the payload block of 32 MiB of the base
      for (const name of [baseName, childName]) {
        const bytesRead = accessor.bytesRead.get(name) ?? 0
        assert.ok(bytesRead <= OPEN_COST + blockCount * BLOCK_COST, `${bytesRead} bytes read in ${name}`)
      }
      assert.equal(accessor.descriptors.size, 0)
    })

    test(`chain of files with 1 MiB, 2 MiB and 32 MiB blocks${suffix}`, async () => {
      const accessor = new GzipMemoryAccessor(FIXTURES)
      const leafName = getName('b2-diff-1m')
      const leaf = await open(accessor, leafName, { maxBlockSize: blockSize })
      const blockCount = await readAll(toBlockSize(await leaf.openChain(), blockSize), withReadAhead)
      assert.equal(blockCount, 17)
      // no part of a file is read twice
      for (const name of [baseName, childName, leafName]) {
        const bytesRead = accessor.bytesRead.get(name) ?? 0
        assert.ok(bytesRead <= OPEN_COST + blockCount * BLOCK_COST, `${bytesRead} bytes read in ${name}`)
      }
      assert.equal(accessor.descriptors.size, 0)
    })
  }

  test('blocks can not be split afterwards', async () => {
    const accessor = new GzipMemoryAccessor(FIXTURES)
    const base = await open(accessor, baseName)
    assert.throws(() => toBlockSize(base, blockSize), RangeError)
    await base.close()
  })
})

describe('parent', () => {
  const childName = getName('a1-diff-2m')
  const parentName = getName('a0-dyn-1m')
  const fixtureChain = getFixtureChain(manifest, childName)

  test('not found', async () => {
    const accessor = new GzipMemoryAccessor(FIXTURES)
    accessor.setFile('alone/child.vhdx', accessor.getFile(childName))
    const child = await open(accessor, 'alone/child.vhdx')
    await assert.rejects(child.openChain(), { code: 'VHDX_PARENT_NOT_FOUND', path: 'alone/child.vhdx' })
    await assert.rejects(child.readBlock(0), { code: 'VHDX_PARENT_NOT_FOUND' })
    await child.close()
    assert.equal(accessor.descriptors.size, 0)
  })

  test('modified since the creation of the child', async () => {
    const accessor = new GzipMemoryAccessor(FIXTURES)
    accessor.setFile('other/child.vhdx', accessor.getFile(childName))
    accessor.setFile('other/' + parentName, accessor.getFile(getName('e0-dyn-2m')))
    const child = await open(accessor, 'other/child.vhdx')
    await assert.rejects(child.openChain(), { code: 'VHDX_PARENT_MISMATCH', parentPath: 'other/' + parentName })
    await child.close()
    assert.equal(accessor.descriptors.size, 0)
  })

  test('that can not be read', async () => {
    const accessor = new GzipMemoryAccessor(FIXTURES)
    accessor.setFile('in-use/child.vhdx', accessor.getFile(childName))
    const parent = patchStructure(accessor.getFile(parentName), 128 * KiB, 4 * KiB, header => header.fill(1, 48, 64))
    accessor.setFile('in-use/' + parentName, parent)
    const child = await open(accessor, 'in-use/child.vhdx')
    await assert.rejects(child.openChain(), { code: 'VHDX_LOG_NOT_EMPTY', path: 'in-use/' + parentName })
    await child.close()
    assert.equal(accessor.descriptors.size, 0)
  })

  test('with another case', async () => {
    const accessor = new GzipMemoryAccessor(FIXTURES)
    accessor.setFile('case/child.vhdx', accessor.getFile(childName))
    accessor.setFile('case/' + parentName.toUpperCase(), accessor.getFile(parentName))
    const child = await open(accessor, 'case/child.vhdx')
    const chain = await child.openChain()
    await assertSameAsWritten(chain, fixtureChain)
    await chain.close()
    assert.equal(accessor.descriptors.size, 0)
  })

  test('in another directory', async () => {
    const accessor = new GzipMemoryAccessor(FIXTURES)
    // the metadata have no checksum
    const child = Buffer.from(accessor.getFile(childName))
    const relativePath = Buffer.from('.\\' + parentName, 'utf16le')
    const otherRelativePath = Buffer.from('..\\p\\' + parentName.slice(3), 'utf16le')
    assert.equal(otherRelativePath.length, relativePath.length)
    otherRelativePath.copy(child, child.indexOf(relativePath))
    accessor.setFile('dir/sub/child.vhdx', child)
    accessor.setFile('dir/p/' + parentName.slice(3), accessor.getFile(parentName))

    const disk = await open(accessor, 'dir/sub/child.vhdx')
    assert.equal(disk.metadata.parentLocator?.relative_path, '..\\p\\' + parentName.slice(3))
    const chain = await disk.openChain()
    await assertSameAsWritten(chain, fixtureChain)
    await chain.close()
    assert.equal(accessor.descriptors.size, 0)
  })
})

describe('headers', () => {
  const name = getName('d0-fixed')
  const REGION_TABLE_OFFSETS = [192 * KiB, 256 * KiB]

  async function openPatched(patch: (file: Buffer) => Buffer): Promise<VhdxAccessor> {
    const accessor = new GzipMemoryAccessor(FIXTURES)
    accessor.setFile('patched.vhdx', patch(accessor.getFile(name)))
    return open(accessor, 'patched.vhdx')
  }

  test('the valid header with the highest sequence number is the current one', async () => {
    const file = new GzipMemoryAccessor(FIXTURES).getFile(name)
    const sequenceNumbers = HEADER_OFFSETS.map(offset => file.readBigUInt64LE(offset + 8))
    assert.ok(sequenceNumbers[0] < sequenceNumbers[1])

    assert.equal((await openPatched(file => file)).header.sequenceNumber, sequenceNumbers[1])

    const withCorruptedHeader = await openPatched(file => {
      const copy = Buffer.from(file)
      copy[HEADER_OFFSETS[1] + 100] ^= 1
      return copy
    })
    assert.equal(withCorruptedHeader.header.sequenceNumber, sequenceNumbers[0])

    const withNewerFirstHeader = await openPatched(file =>
      patchStructure(file, HEADER_OFFSETS[0], HEADER_SIZE, header =>
        header.writeBigUInt64LE(sequenceNumbers[1] + 1n, 8)
      )
    )
    assert.equal(withNewerFirstHeader.header.sequenceNumber, sequenceNumbers[1] + 1n)

    await assert.rejects(
      openPatched(file => {
        const copy = Buffer.from(file)
        copy[HEADER_OFFSETS[0] + 100] ^= 1
        copy[HEADER_OFFSETS[1] + 100] ^= 1
        return copy
      }),
      { code: 'VHDX_INVALID', path: 'patched.vhdx' }
    )
  })

  test('a file with a log that is not empty is refused', async () => {
    await assert.rejects(
      openPatched(file => patchStructure(file, HEADER_OFFSETS[1], HEADER_SIZE, header => header.fill(0xab, 48, 64))),
      { code: 'VHDX_LOG_NOT_EMPTY', path: 'patched.vhdx', logGuid: 'abababab-abab-abab-abab-abababababab' }
    )
  })

  test('an unknown required region is refused, an optional one is ignored', async () => {
    const addRegion = (required: number) => (file: Buffer) =>
      REGION_TABLE_OFFSETS.reduce(
        (file, offset) =>
          patchStructure(file, offset, 64 * KiB, table => {
            const entryCount = table.readUInt32LE(8)
            table.writeUInt32LE(entryCount + 1, 8)
            const entry = table.subarray(16 + entryCount * 32, 16 + (entryCount + 1) * 32)
            entry.fill(0x11, 0, 16)
            entry.writeUInt32LE(required, 28)
          }),
        file
      )
    await assert.rejects(openPatched(addRegion(1)), { code: 'VHDX_UNSUPPORTED' })
    const disk = await openPatched(addRegion(0))
    assert.equal(disk.getVirtualSize(), manifest.get(name)?.virtualSize)
  })

  test('a corrupted region table is ignored if the other one is valid', async () => {
    const corrupt = (offsets: number[]) => (file: Buffer) => {
      const copy = Buffer.from(file)
      for (const offset of offsets) {
        copy[offset + 20] ^= 1
      }
      return copy
    }
    await openPatched(corrupt([REGION_TABLE_OFFSETS[0]]))
    await assert.rejects(openPatched(corrupt(REGION_TABLE_OFFSETS)), { code: 'VHDX_INVALID' })
  })

  test('not a VHDX file', async () => {
    await assert.rejects(
      openPatched(() => Buffer.alloc(MiB)),
      { code: 'VHDX_INVALID' }
    )
    await assert.rejects(
      openPatched(() => Buffer.alloc(100)),
      { code: 'VHDX_SHORT_READ' }
    )
  })
})
