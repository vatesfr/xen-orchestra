import { describe, test } from 'node:test'
import { strict as assert } from 'node:assert'

import {
  COMPRESSION_DEFLATE,
  COMPRESSION_NONE,
  FLAG_COMPRESSED_GRAINS,
  FLAG_MARKERS,
  FLAG_NEW_LINE_TEST,
  GRAIN_DIRECTORY_AT_END,
  MAX_CAPACITY_SECTORS,
} from './_constants.mjs'
import { checkSparseHeader, type VmdkSparseHeader } from './_header.mjs'

const FILE_SIZE = 1024 * 1024

/** a 10MiB `monolithicSparse`, as written by qemu-img */
const SPARSE: VmdkSparseHeader = {
  version: 1,
  flags: FLAG_NEW_LINE_TEST,
  capacitySectors: 20480,
  grainSizeSectors: 128,
  descriptorOffsetSectors: 1,
  descriptorSizeSectors: 20,
  numGTEsPerGT: 512,
  grainDirectoryOffsetSectors: 26,
  rGrainDirectoryOffsetSectors: 21,
  overheadSectors: 128,
  compressionMethod: COMPRESSION_NONE,
}

const STREAM_OPTIMIZED: VmdkSparseHeader = {
  ...SPARSE,
  version: 3,
  flags: FLAG_NEW_LINE_TEST | FLAG_COMPRESSED_GRAINS | FLAG_MARKERS,
  compressionMethod: COMPRESSION_DEFLATE,
}

describe('checkSparseHeader', () => {
  test('accepts both variants', () => {
    checkSparseHeader(SPARSE, FILE_SIZE)
    checkSparseHeader(STREAM_OPTIMIZED, FILE_SIZE)
  })

  test('accepts grains from 4KiB to 2MiB', () => {
    for (const grainSizeSectors of [8, 128, 4096]) {
      checkSparseHeader({ ...SPARSE, grainSizeSectors }, FILE_SIZE)
    }
  })

  test('accepts a disk of 64TiB', () => {
    checkSparseHeader({ ...SPARSE, capacitySectors: MAX_CAPACITY_SECTORS }, 16 * FILE_SIZE)
  })

  const refused: Array<[string, Partial<VmdkSparseHeader>, RegExp]> = [
    ['no capacity', { capacitySectors: 0 }, /capacitySectors.* 0$/],
    ['negative capacity', { capacitySectors: -1 }, /capacitySectors.* -1$/],
    ['capacity too big', { capacitySectors: MAX_CAPACITY_SECTORS + 1 }, /capacitySectors.* 137438953473$/],
    ['no grain size', { grainSizeSectors: 0 }, /grainSizeSectors.* 0$/],
    ['grain too small', { grainSizeSectors: 4 }, /grainSizeSectors.* 4$/],
    ['grain too big', { grainSizeSectors: 8192 }, /grainSizeSectors.* 8192$/],
    ['grain not a power of two', { grainSizeSectors: 100 }, /grainSizeSectors.* 100$/],
    ['grain not a power of two on 32 bits', { grainSizeSectors: 2 ** 32 + 128 }, /grainSizeSectors.* 4294967424$/],
    ['unusual grain table', { numGTEsPerGT: 1024 }, /numGTEsPerGT.* 1024$/],
    ['unknown compression', { compressionMethod: 2 }, /compressionMethod.* 2$/],
    ['compression without the flag', { compressionMethod: COMPRESSION_DEFLATE }, /compressionMethod.*flags/],
    ['compression flag without a method', { flags: FLAG_COMPRESSED_GRAINS | FLAG_MARKERS }, /compressionMethod.*flags/],
    [
      'compressed grains without markers',
      { flags: FLAG_COMPRESSED_GRAINS, compressionMethod: COMPRESSION_DEFLATE },
      /flags.*markers/,
    ],
    ['directory in the header', { grainDirectoryOffsetSectors: 0 }, /grainDirectoryOffsetSectors.* 0$/],
    [
      'directory only described by the footer',
      { grainDirectoryOffsetSectors: GRAIN_DIRECTORY_AT_END },
      /grainDirectoryOffsetSectors.* -1$/,
    ],
    ['directory past the end', { grainDirectoryOffsetSectors: 2048 }, /grainDirectoryOffsetSectors.* 2048$/],
    [
      // one entry per 32MiB: 2TiB need 512 sectors of directory
      'directory cut by the end',
      { capacitySectors: 2 ** 32, grainDirectoryOffsetSectors: 2000 },
      /grainDirectoryOffsetSectors.* 2000$/,
    ],
  ]
  for (const [name, change, expected] of refused) {
    test(`refuses: ${name}`, () => {
      assert.throws(() => checkSparseHeader({ ...SPARSE, ...change }, FILE_SIZE), expected)
    })
  }
})
