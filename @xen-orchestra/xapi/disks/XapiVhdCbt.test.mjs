import assert from 'node:assert'
import { describe, it } from 'node:test'
import { XapiVhdCbtSource } from './XapiVhdCbt.mjs'

const MiB = 1024 * 1024

// one bit per 64KiB block => 4 bytes per 2MiB block
async function openCbt(bitmap, virtualSize) {
  const xapi = {
    getField: async (type, ref, field) => (field === 'cbt_enabled' ? true : virtualSize),
    VDI_listChangedBlock: async () => bitmap,
  }
  const source = new XapiVhdCbtSource({
    vdiRef: 'vdi',
    baseRef: 'base',
    xapi,
    nbdConcurrency: 1,
    onlyListChangedBlocks: true,
  })
  await source.init()
  return source
}

describe('XapiVhdCbtSource', () => {
  it('lists the 2MiB blocks with at least one changed 64KiB block', async () => {
    const bitmap = Buffer.from([0, 0, 0, 1, 0, 0, 0, 0, 0x80, 0, 0, 0])
    const source = await openCbt(bitmap, 6 * MiB)
    assert.deepStrictEqual(source.getBlockIndexes(), [0, 2])
    assert.strictEqual(source.hasBlock(0), true)
    assert.strictEqual(source.hasBlock(1), false)
    assert.strictEqual(source.hasBlock(2), true)
  })

  it('handles a bitmap not ending on a 2MiB boundary (virtual size not a multiple of 2MiB)', async () => {
    // 5MiB disk => 80 64KiB blocks => 10 bytes: the last 2MiB block only has 2 bytes of bitmap
    const bitmap = Buffer.from([0, 0, 0, 0, 0, 0, 0, 0, 0, 1])
    const source = await openCbt(bitmap, 5 * MiB)
    assert.deepStrictEqual(source.getBlockIndexes(), [2])
    assert.strictEqual(source.hasBlock(1), false)
    assert.strictEqual(source.hasBlock(2), true)

    const unchangedTail = await openCbt(Buffer.from([0, 0, 0, 1, 0, 0, 0, 0, 0, 0]), 5 * MiB)
    assert.deepStrictEqual(unchangedTail.getBlockIndexes(), [0])
    assert.strictEqual(unchangedTail.hasBlock(2), false)
  })
})
