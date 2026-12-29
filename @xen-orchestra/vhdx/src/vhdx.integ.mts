// Reads the files generated on a Hyper-V host by `fixtures/generate-fixtures.ps1 -Set integ` (or `unit`):
// XO_VHDX_INTEG_DIR must be a local directory (a copy or a SMB mount) with these files and their manifest.json

import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { createWriteStream } from 'node:fs'
import { mkdtemp, open, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { describe, test } from 'node:test'
import { promisify } from 'node:util'
import { ReadAhead } from '@xen-orchestra/disk-transform'
import { toQcow2Stream } from '@xen-orchestra/qcow2'

import { openVhdxDelta } from './delta.mjs'
import {
  assertSameAsWindows,
  assertSameAsWritten,
  type FixtureFile,
  getFixtureChain,
  hasTrim,
  hashContent,
  isSameContent,
  loadManifest,
  LocalAccessor,
  readContent,
} from './fixtures.fixture.mjs'
import { toBlockSize } from './toBlockSize.mjs'
import { VhdxAccessor } from './VhdxAccessor.mjs'

const directory = process.env.XO_VHDX_INTEG_DIR
const skip = directory === undefined ? 'XO_VHDX_INTEG_DIR is not set' : false
const manifest = directory === undefined ? new Map<string, FixtureFile>() : loadManifest(directory)
const files = [...manifest.values()]
const KiB = 1024
const MiB = 1024 * KiB

/** opened with blocks of at most the size of the chunks hashed on Windows */
async function openVhdx(file: FixtureFile, accessor = new LocalAccessor(directory ?? '')): Promise<VhdxAccessor> {
  const disk = new VhdxAccessor(accessor, file.file, { maxBlockSize: file.chunkSize })
  await disk.init()
  return disk
}

/** converts with qemu-img, and gives a function reading the result */
async function withQemuRawCopy(
  path: string,
  format: string,
  check: (read: (offset: number, length: number) => Promise<Buffer>) => Promise<void>
): Promise<void> {
  const temporaryDirectory = await mkdtemp(join(tmpdir(), 'xo-vhdx-'))
  try {
    const rawPath = join(temporaryDirectory, 'raw')
    await promisify(execFile)('qemu-img', ['convert', '-f', format, '-O', 'raw', path, rawPath])
    const raw = await open(rawPath, 'r')
    try {
      await check(async (offset, length) => {
        const data = Buffer.alloc(length)
        // a read after the end of the file leaves the zeros
        await raw.read(data, 0, length, offset)
        return data
      })
    } finally {
      await raw.close()
    }
  } finally {
    await rm(temporaryDirectory, { recursive: true })
  }
}

describe('a file as the leaf of its chain', { skip }, () => {
  for (const file of files) {
    test(file.file, async () => {
      const leaf = await openVhdx(file)
      const chain = await leaf.openChain()
      try {
        await assertSameAsWindows(toBlockSize(chain, file.chunkSize), file)

        const fixtureChain = getFixtureChain(manifest, file.file)
        if (!hasTrim(fixtureChain)) {
          await assertSameAsWritten(chain, fixtureChain)
        }
      } finally {
        await chain.close()
      }
    })
  }
})

describe('the delta since an ancestor', { skip }, () => {
  for (const file of files) {
    const ancestors = getFixtureChain(manifest, file.file).slice(0, -1)
    for (const [baseIndex, base] of ancestors.entries()) {
      test(`${file.file} since ${base.file}`, async () => {
        const accessor = new LocalAccessor(directory ?? '')
        const blockSize = file.chunkSize
        const newerFileCount = ancestors.length - baseIndex
        const leaf = await openVhdx(file, accessor)
        const delta = await openVhdxDelta(leaf, newerFileCount, blockSize)
        // read as a consumer does, with more concurrent reads than what ReadAhead does by default
        const indexes = new Set<number>()
        for await (const { index, data } of new ReadAhead(delta, { maxNumber: 10, maxPercent: 100 }).diskBlocks()) {
          indexes.add(index)
          const length = Math.min(blockSize, file.virtualSize - index * blockSize)
          assert.equal(hashContent(data.subarray(0, length)), file.sha256[index], `block ${index}`)
        }
        for (let index = 0; index * blockSize < file.virtualSize; index++) {
          if (!indexes.has(index)) {
            // Windows reads the same data in the base and in the leaf: the block is not needed
            assert.equal(base.sha256[index], file.sha256[index], `block ${index} is missing`)
          }
        }

        // a file is read for the blocks of the delta: not for its whole payload blocks, and not twice.
        // 3 MiB for its headers, metadata, BAT and a sector bitmap block, 4 KiB for a part of a sector bitmap
        const maxBytesRead = 3 * MiB + indexes.size * (blockSize + 4 * KiB)
        for (const [path, bytesRead] of accessor.bytesRead) {
          assert.ok(bytesRead <= maxBytesRead, `${bytesRead} bytes read in ${path} for ${indexes.size} blocks`)
        }
      })
    }
  }
})

describe('against qemu-img', { skip }, () => {
  // qemu 7.2 reads neither the differencing files nor the ones with 4096 bytes logical sectors
  for (const file of files.filter(file => file.parent === null && file.logicalSectorSize === 512)) {
    test(`${file.file} read by qemu-img`, async () => {
      const { chunkSize, virtualSize } = file
      const disk = toBlockSize(await openVhdx(file), chunkSize)
      try {
        await withQemuRawCopy(join(directory ?? '', file.file), 'vhdx', async read => {
          for (let index = 0; index * chunkSize < virtualSize; index++) {
            const expected = await read(index * chunkSize, Math.min(chunkSize, virtualSize - index * chunkSize))
            assert.ok(isSameContent(await readContent(disk, index), expected), `block ${index}`)
          }
        })
      } finally {
        await disk.close()
      }
    })
  }

  // a consumer reads the disk through its block generator, and closes it
  for (const file of files.filter(file => !files.some(other => other.parent === file.file))) {
    test(`${file.file} and its chain converted to qcow2`, async () => {
      const { chunkSize, virtualSize } = file
      const temporaryDirectory = await mkdtemp(join(tmpdir(), 'xo-vhdx-'))
      try {
        const leaf = await openVhdx(file)
        const qcow2Path = join(temporaryDirectory, 'disk.qcow2')
        const stream = await toQcow2Stream(toBlockSize(await leaf.openChain(), chunkSize))
        await pipeline(stream, createWriteStream(qcow2Path))
        await withQemuRawCopy(qcow2Path, 'qcow2', async read => {
          for (let index = 0; index * chunkSize < virtualSize; index++) {
            const data = await read(index * chunkSize, Math.min(chunkSize, virtualSize - index * chunkSize))
            assert.equal(hashContent(data), file.sha256[index], `block ${index}`)
          }
        })
      } finally {
        await rm(temporaryDirectory, { recursive: true })
      }
    })
  }
})
