import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { md4 } from './md4.mjs'

describe('md4', () => {
  // RFC 1320 §A.5 test suite; the digests have been reproduced with the MD4 of
  // pyspnego (tests/generate-vectors.py, `primitives.md4`).
  const rfc1320Vectors: ReadonlyArray<readonly [string, string]> = [
    ['', '31d6cfe0d16ae931b73c59d7e0c089c0'],
    ['a', 'bde52cb31de33e46245e05fbdbd6fb24'],
    ['abc', 'a448017aaf21d8525fc10ae87aa6729d'],
    ['message digest', 'd9130a8164549fe818874806e1c7014b'],
    ['abcdefghijklmnopqrstuvwxyz', 'd79e1c308aa5bbcdeea8ed63df412da9'],
    ['ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789', '043f8582f241db351ce627e153e7f0e4'],
    ['1234567890'.repeat(8), 'e33b4ddc9c38f2199c3e7b164fcc0536'],
  ]

  for (const [message, digest] of rfc1320Vectors) {
    it(`hashes ${JSON.stringify(message)} (RFC 1320)`, () => {
      assert.equal(md4(Buffer.from(message, 'latin1')).toString('hex'), digest)
    })
  }

  // Around the padding boundary: up to 55 bytes the length field fits in the
  // same block, from 56 bytes a second block is needed. Digests from the MD4 of
  // pyspnego (tests/generate-vectors.py, `primitives.md4`).
  const paddingVectors: ReadonlyArray<readonly [number, string]> = [
    [55, 'c889c81dd86c4d2e025778944ea02881'],
    [56, 'd5f9a9e9257077a5f08b0b92f348b0ad'],
    [64, '52f5076fabd22680234a3fa9f9dc5732'],
  ]

  for (const [length, digest] of paddingVectors) {
    it(`pads a ${length}-byte message`, () => {
      assert.equal(md4(Buffer.alloc(length, 'a')).toString('hex'), digest)
    })
  }
})
