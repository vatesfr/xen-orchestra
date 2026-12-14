import { describe, it } from 'node:test'
import { strict as assert } from 'node:assert'

import { resolveIpConflict } from './ip-conflict.js'

const halted1 = { vm: 'halted1', running: false }
const halted2 = { vm: 'halted2', running: false }
const running1 = { vm: 'running1', running: true }
const running2 = { vm: 'running2', running: true }
const managed = vm => ({ managed: true, ...vm })

describe('resolveIpConflict', () => {
  it('never takes an IP that is not assigned to any object', () => {
    for (const candidates of [[halted1], [running1], [halted1, running1, halted2]]) {
      const { owner, reason } = resolveIpConflict(candidates, undefined)
      assert.equal(owner, undefined)
      assert.equal(reason, 'Already exists in Netbox without being assigned')
    }
  })

  it('never takes an IP from an object not managed by XO', () => {
    const { owner, reason } = resolveIpConflict([running1], { managed: false })
    assert.equal(owner, undefined)
    assert.equal(reason, 'Already assigned to an object not managed by XO')
  })

  it('does not report a VM reporting the same IP on several interfaces', () => {
    const holder = managed(running1)
    assert.deepEqual(resolveIpConflict([running1, running1], holder), { owner: holder })
  })

  it('moves the IP from a halted holder to the only running VM', () => {
    const { owner, reason, expected } = resolveIpConflict([running1], managed(halted1))
    assert.equal(owner, running1)
    assert.equal(reason, 'Assigned to the only running VM')
    assert.equal(expected, true)
  })

  it('moves the IP to a running VM reporting it on several interfaces', () => {
    const { owner, reason, expected } = resolveIpConflict([running1, running1], managed(halted1))
    assert.equal(owner, running1)
    assert.equal(reason, 'Assigned to the only running VM')
    assert.equal(expected, true)
  })

  it('keeps the IP on a running holder', () => {
    const holder = managed(running1)
    const { owner, reason, expected } = resolveIpConflict([halted1], holder)
    assert.equal(owner, holder)
    assert.equal(reason, 'Assigned to the only running VM')
    assert.equal(expected, true)
  })

  it('keeps the IP on the holder if several VMs are running', () => {
    const holder = managed(halted1)
    const { owner, reason, expected } = resolveIpConflict([running1, running2], holder)
    assert.equal(owner, holder)
    assert.equal(reason, 'Kept on the VM already holding it')
    assert.equal(expected, false)
  })

  it('keeps the IP on the holder if all VMs are halted', () => {
    const holder = managed(halted1)
    const { owner, reason, expected } = resolveIpConflict([halted2], holder)
    assert.equal(owner, holder)
    assert.equal(reason, 'Kept on the VM already holding it')
    assert.equal(expected, true)
  })
})
