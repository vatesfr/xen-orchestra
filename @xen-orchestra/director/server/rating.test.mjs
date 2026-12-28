import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { rate, tierFromTags } from './rating.mjs'

const RATES = { vcpuHour: 0.01, memoryGibHour: 0.005, storageGibHour: { standard: 0.0001, rapide: 0.0002 } }
const GIB = 1024 ** 3

describe('rate', () => {
  it('counts compute while running and disks per tier', () => {
    const tiers = new Map([
      ['sr-1', 'standard'],
      ['sr-2', 'rapide'],
    ])
    const result = rate(
      {
        running: true,
        vcpus: 2,
        memoryBytes: 4 * GIB,
        disks: [
          { srUuid: 'sr-1', bytes: 20 * GIB },
          { srUuid: 'sr-2', bytes: 10 * GIB },
        ],
      },
      1,
      tiers,
      RATES
    )
    assert.deepEqual(result.storageGibHours, { standard: 20, rapide: 10 })
    assert.equal(result.vcpuHours, 2)
    assert.equal(result.memoryGibHours, 4)
    assert.ok(Math.abs(result.cost - (0.02 + 0.02 + 0.002 + 0.002)) < 1e-12)
  })

  it('counts only the disks of a stopped VM', () => {
    const result = rate(
      { running: false, vcpus: 2, memoryBytes: 4 * GIB, disks: [{ srUuid: 'sr-1', bytes: 10 * GIB }] },
      2,
      new Map([['sr-1', 'standard']]),
      RATES
    )
    assert.equal(result.vcpuHours, 0)
    assert.equal(result.memoryGibHours, 0)
    assert.ok(Math.abs(result.cost - 10 * 2 * 0.0001) < 1e-12)
  })

  it('keeps an unpriced disk as a quantity without cost', () => {
    const result = rate(
      { running: false, vcpus: 1, memoryBytes: GIB, disks: [{ srUuid: 'sr-x', bytes: 5 * GIB }] },
      1,
      new Map(),
      RATES
    )
    assert.deepEqual(result.storageGibHours, { unpriced: 5 })
    assert.equal(result.cost, 0)
  })
})

describe('tierFromTags', () => {
  it('reads the tier tag and refuses two', () => {
    assert.equal(tierFromTags(['foo', 'director:tier=rapide']), 'rapide')
    assert.equal(tierFromTags(['foo']), undefined)
    assert.throws(() => tierFromTags(['director:tier=a', 'director:tier=b']), /several tiers/)
  })
})
