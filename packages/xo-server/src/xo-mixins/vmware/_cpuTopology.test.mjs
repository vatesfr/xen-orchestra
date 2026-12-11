import { strict as assert } from 'node:assert'
import test from 'node:test'

import { getCoresPerSocket } from './_cpuTopology.mjs'

test('getCoresPerSocket', async t => {
  await t.test('keeps the topology of the source VM when it divides the vCPU count', () => {
    assert.equal(getCoresPerSocket(4, 2), 2)
    assert.equal(getCoresPerSocket(6, 3), 3)
    assert.equal(getCoresPerSocket(1, 1), 1)
  })

  await t.test('puts every vCPU on one socket when the source topology does not divide the vCPU count', () => {
    assert.equal(getCoresPerSocket(1, 2), 1)
    assert.equal(getCoresPerSocket(3, 2), 3)
  })

  await t.test('puts every vCPU on one socket when the source topology is unknown', () => {
    assert.equal(getCoresPerSocket(3, undefined), 3)
    assert.equal(getCoresPerSocket(3, NaN), 3)
    assert.equal(getCoresPerSocket(3, 0), 3)
  })
})
