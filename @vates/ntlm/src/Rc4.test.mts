import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { Rc4 } from './Rc4.mjs'

describe('Rc4', () => {
  // RFC 6229 §2 key streams (40-bit and 128-bit keys) at the offsets it lists;
  // reproduced with the RC4 pyspnego uses (tests/generate-vectors.py,
  // `primitives.rc4_keystream`).
  const rfc6229Vectors = [
    {
      key: '0102030405',
      keyStream: {
        0: 'b2396305f03dc027ccc3524a0a1118a8',
        16: '6982944f18fc82d589c403a47a0d0919',
        240: '28cb1132c96ce286421dcaadb8b69eae',
        256: '1cfcf62b03eddb641d77dfcf7f8d8c93',
      },
    },
    {
      key: '0102030405060708090a0b0c0d0e0f10',
      keyStream: {
        0: '9ac7cc9a609d1ef7b2932899cde41b97',
        16: '5248c4959014126a6e8a84f11d1a9e1c',
        240: '065902e4b620f6cc36c8589f66432f2b',
        256: 'd39d566bc6bce3010768151549f3873f',
      },
    },
  ]

  for (const { key, keyStream } of rfc6229Vectors) {
    it(`generates the RFC 6229 key stream of a ${key.length * 4}-bit key`, () => {
      // encrypting zeros gives the key stream itself
      const stream = new Rc4(Buffer.from(key, 'hex')).update(Buffer.alloc(272))
      for (const [offset, expected] of Object.entries(keyStream)) {
        const start = Number(offset)
        assert.equal(stream.subarray(start, start + 16).toString('hex'), expected, `offset ${offset}`)
      }
    })
  }

  it('continues the key stream across updates', () => {
    const cipher = new Rc4(Buffer.from('0102030405', 'hex'))
    assert.equal(cipher.update(Buffer.alloc(16)).toString('hex'), 'b2396305f03dc027ccc3524a0a1118a8')
    assert.equal(cipher.update(Buffer.alloc(0)).length, 0)
    assert.equal(cipher.update(Buffer.alloc(16)).toString('hex'), '6982944f18fc82d589c403a47a0d0919')
  })

  it('xors the data with the key stream', () => {
    const data = Buffer.from('ffffffffffffffffffffffffffffffff', 'hex')
    const encrypted = new Rc4(Buffer.from('0102030405', 'hex')).update(data)
    // bitwise complement of the first 16 bytes of the key stream
    assert.equal(encrypted.toString('hex'), '4dc69cfa0fc23fd8333cadb5f5eee757')
    assert.deepEqual(new Rc4(Buffer.from('0102030405', 'hex')).update(encrypted), data)
  })
})
