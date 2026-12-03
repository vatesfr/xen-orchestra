import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { invalidParameters } from 'xo-common/api-errors.js'

import Vif from './vif.mjs'

function createXapi({ vlanFiltering }) {
  const calls = []
  const xapi = {
    pool: { uuid: 'pool-1' },
    async call(method) {
      calls.push(method)
      return method === 'VIF.create' ? 'OpaqueRef:vif-1' : undefined
    },
    async callAsync(method) {
      calls.push(method)
    },
    async getField(type, ref, field) {
      return field === 'power_state' ? 'Running' : 1500
    },
    hasMethod(name) {
      return vlanFiltering && name === 'VIF.set_trunks'
    },
  }
  return { calls, xapi }
}

const params = { device: '0', network: 'OpaqueRef:network-1', VM: 'OpaqueRef:vm-1' }

describe('Vif.create', () => {
  it('refuses trunks without creating anything when the pool has no VLAN filtering', async () => {
    const { calls, xapi } = createXapi({ vlanFiltering: false })

    await assert.rejects(Vif.prototype.create.call(xapi, { ...params, trunks: [10] }), error =>
      invalidParameters.is(error, { errors: [{ field: 'trunks' }] })
    )
    assert.deepEqual(calls, [])
  })

  it('creates a VIF without trunks when the pool has no VLAN filtering', async () => {
    const { calls, xapi } = createXapi({ vlanFiltering: false })

    assert.equal(await Vif.prototype.create.call(xapi, { ...params, trunks: [] }), 'OpaqueRef:vif-1')
    assert.deepEqual(calls, ['VIF.create', 'VIF.plug'])
  })

  it('creates the VIF with its trunks when the pool has VLAN filtering', async () => {
    const { calls, xapi } = createXapi({ vlanFiltering: true })

    assert.equal(await Vif.prototype.create.call(xapi, { ...params, trunks: [10] }), 'OpaqueRef:vif-1')
    assert.deepEqual(calls, ['VIF.create', 'VIF.plug'])
  })
})
