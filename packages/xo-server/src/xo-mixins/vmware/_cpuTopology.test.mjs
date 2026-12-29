import { strict as assert } from 'node:assert'
import test from 'node:test'

import { getCoresPerSocket } from './_cpuTopology.mjs'

test('getCoresPerSocket', async t => {
  await t.test('keeps the topology of the template when it divides the vCPU count', () => {
    assert.equal(getCoresPerSocket(4, '2'), 2)
    assert.equal(getCoresPerSocket(6, '3'), 3)
    assert.equal(getCoresPerSocket(32, '2'), 2)
  })

  await t.test('keeps 1 core per socket when the template does not set it', () => {
    assert.equal(getCoresPerSocket(3, undefined), 1)
  })

  await t.test('puts every vCPU on one socket when the template topology does not divide the vCPU count', () => {
    assert.equal(getCoresPerSocket(1, '2'), 1)
    assert.equal(getCoresPerSocket(3, '2'), 3)
  })

  await t.test('puts every vCPU on one socket when the template topology is invalid', () => {
    assert.equal(getCoresPerSocket(3, 'foo'), 3)
    assert.equal(getCoresPerSocket(3, '0'), 3)
  })
})
