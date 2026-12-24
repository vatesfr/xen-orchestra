import { afterEach, beforeEach, describe, test } from 'node:test'
import { strict as assert } from 'node:assert'
import { randomBytes } from 'node:crypto'
import { deflateSync } from 'node:zlib'

import { inflate } from './_inflate.mjs'

const GRAIN_SIZE = 64 * 1024

describe('inflate', () => {
  const unhandled: unknown[] = []
  const onUnhandled = (error: unknown) => unhandled.push(error)

  beforeEach(() => {
    unhandled.length = 0
    process.on('unhandledRejection', onUnhandled)
  })
  afterEach(async () => {
    // unhandled rejections are emitted once the microtasks are done
    await new Promise(resolve => setTimeout(resolve, 10))
    process.off('unhandledRejection', onUnhandled)
    assert.deepEqual(unhandled, [], 'an unhandled rejection would stop the process')
  })

  test('gives back the original data', async () => {
    for (const data of [randomBytes(GRAIN_SIZE), Buffer.alloc(GRAIN_SIZE, 1), randomBytes(2560), Buffer.alloc(0)]) {
      assert.ok(data.equals(await inflate(deflateSync(data), GRAIN_SIZE)))
    }
  })

  test('ignores the zeros after the end of the data', async () => {
    // the checksum of the second one ends with a zero too
    for (const data of [randomBytes(GRAIN_SIZE), Buffer.from([0xff])]) {
      for (const paddingSize of [1, 20, 511]) {
        const padded = Buffer.concat([deflateSync(data), Buffer.alloc(paddingSize)])
        assert.ok(data.equals(await inflate(padded, GRAIN_SIZE)), `${data.length} bytes, padding of ${paddingSize}`)
      }
    }
  })

  test('refuses an output larger than expected', async () => {
    await assert.rejects(inflate(deflateSync(Buffer.alloc(GRAIN_SIZE + 1)), GRAIN_SIZE), /more than 65536 bytes/)
    await assert.rejects(inflate(deflateSync(Buffer.alloc(64 * GRAIN_SIZE)), GRAIN_SIZE), /more than 65536 bytes/)
  })

  test('refuses truncated data with a message', async () => {
    const compressed = deflateSync(randomBytes(GRAIN_SIZE))
    await assert.rejects(inflate(compressed.subarray(0, 1000), GRAIN_SIZE), /invalid deflate data: .+/)
    await assert.rejects(inflate(Buffer.alloc(0), GRAIN_SIZE), /invalid deflate data: .+/)
    const padded = Buffer.concat([compressed.subarray(0, 1000), Buffer.alloc(20)])
    await assert.rejects(inflate(padded, GRAIN_SIZE), /invalid deflate data: .+/)
  })

  test('refuses invalid data with a message', async () => {
    await assert.rejects(inflate(Buffer.alloc(1000, 0xff), GRAIN_SIZE), /invalid deflate data: .+/)
    const damaged = deflateSync(randomBytes(GRAIN_SIZE))
    damaged[damaged.length - 1] ^= 0xff
    await assert.rejects(inflate(damaged, GRAIN_SIZE), /invalid deflate data: .+/, 'the checksum is verified')
  })
})
