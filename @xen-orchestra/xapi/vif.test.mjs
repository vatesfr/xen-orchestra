import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { invalidParameters } from 'xo-common/api-errors.js'

import Vif from './vif.mjs'

function createXapi({ setTrunksError, destroyError } = {}) {
  const calls = []
  const xapi = {
    pool: { uuid: 'pool-1' },
    async call(method, ...args) {
      calls.push(method === 'VIF.create' ? [method, 'trunks' in args[0]] : method)
      if (method === 'VIF.set_trunks' && setTrunksError !== undefined) {
        throw setTrunksError
      }
      if (method === 'VIF.destroy' && destroyError !== undefined) {
        throw destroyError
      }
      return method === 'VIF.create' ? 'OpaqueRef:vif-1' : undefined
    },
    async callAsync(method) {
      calls.push(method)
    },
    async getField(type, ref, field) {
      return field === 'power_state' ? 'Running' : 1500
    },
  }
  return { calls, xapi }
}

const methodUnknown = Object.assign(new Error('MESSAGE_METHOD_UNKNOWN'), { code: 'MESSAGE_METHOD_UNKNOWN' })
const params = { device: '0', network: 'OpaqueRef:network-1', VM: 'OpaqueRef:vm-1' }

describe('Vif.create', () => {
  it('sets the trunks after the creation, before the VIF is plugged', async () => {
    const { calls, xapi } = createXapi()

    assert.equal(await Vif.prototype.create.call(xapi, { ...params, trunks: [10] }), 'OpaqueRef:vif-1')
    assert.deepEqual(calls, [['VIF.create', false], 'VIF.set_trunks', 'VIF.plug'])
  })

  it('destroys the VIF and refuses the trunks when the pool has no VLAN filtering', async () => {
    const { calls, xapi } = createXapi({ setTrunksError: methodUnknown })

    await assert.rejects(Vif.prototype.create.call(xapi, { ...params, trunks: [10] }), error =>
      invalidParameters.is(error, { errors: [{ field: 'trunks' }] })
    )
    assert.deepEqual(calls, [['VIF.create', false], 'VIF.set_trunks', 'VIF.destroy'])
  })

  it('still reports the trunks error when the VIF cannot be destroyed', async () => {
    const { xapi } = createXapi({ setTrunksError: methodUnknown, destroyError: new Error('boom') })

    await assert.rejects(Vif.prototype.create.call(xapi, { ...params, trunks: [10] }), error =>
      invalidParameters.is(error, { errors: [{ field: 'trunks' }] })
    )
  })

  it('destroys the VIF and rethrows any other error of VIF.set_trunks', async () => {
    const error = Object.assign(new Error('NETWORK_INCOMPATIBLE_WITH_TRUNKS'), {
      code: 'NETWORK_INCOMPATIBLE_WITH_TRUNKS',
    })
    const { calls, xapi } = createXapi({ setTrunksError: error })

    await assert.rejects(Vif.prototype.create.call(xapi, { ...params, trunks: [10] }), error)
    assert.deepEqual(calls, [['VIF.create', false], 'VIF.set_trunks', 'VIF.destroy'])
  })

  it('does not call VIF.set_trunks when no trunks are asked', async () => {
    const { calls, xapi } = createXapi({ setTrunksError: methodUnknown })

    await Vif.prototype.create.call(xapi, { ...params, trunks: [] })
    assert.deepEqual(calls, [['VIF.create', false], 'VIF.plug'])
  })
})
