import assert from 'node:assert/strict'
import { test } from 'node:test'
import { crc32c } from './crc32c.mjs'

test('crc32c', () => {
  // check values of the CRC-32C (iSCSI) of RFC 3720, B.4
  assert.equal(crc32c(Buffer.from('123456789')), 0xe3069283)
  assert.equal(crc32c(Buffer.alloc(32, 0)), 0x8a9136aa)
  assert.equal(crc32c(Buffer.alloc(32, 0xff)), 0x62a8ab43)
  assert.equal(crc32c(Buffer.alloc(0)), 0)
})
