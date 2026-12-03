import { strict as assert } from 'node:assert'
import test from 'node:test'
import { incorrectState } from 'xo-common/api-errors.js'

import Pif from './pif.mjs'

const { describe, it } = test

const PIF_REF = 'OpaqueRef:pif'

function createFakeXapi(pif) {
  const calls = []
  const xapi = {
    getRecord: async () => ({
      management: false,
      physical: false,
      uuid: 'pif-uuid',
      VLAN_master_of: 'OpaqueRef:NULL',
      bond_master_of: [],
      tunnel_access_PIF_of: [],
      ...pif,
    }),
    callAsync: async (...args) => {
      calls.push(args)
    },
  }
  return {
    calls,
    destroy: () => Pif.prototype.destroy.call(xapi, PIF_REF),
    forget: () => Pif.prototype.forget.call(xapi, PIF_REF),
  }
}

describe('Pif#forget', () => {
  it('forgets a physical PIF', async () => {
    const { calls, forget } = createFakeXapi({ physical: true })
    await forget()
    assert.deepEqual(calls, [['PIF.forget', PIF_REF]])
  })

  it('refuses to forget a virtual PIF', async () => {
    const { calls, forget } = createFakeXapi({ VLAN_master_of: 'OpaqueRef:vlan' })
    await assert.rejects(forget(), error => incorrectState.is(error))
    assert.deepEqual(calls, [])
  })

  it('refuses to forget the management interface', async () => {
    const { calls, forget } = createFakeXapi({ management: true, physical: true })
    await assert.rejects(forget(), error => incorrectState.is(error))
    assert.deepEqual(calls, [])
  })
})

describe('Pif#destroy', () => {
  it('refuses to destroy a physical PIF', async () => {
    const { calls, destroy } = createFakeXapi({ physical: true })
    await assert.rejects(destroy(), error => incorrectState.is(error))
    assert.deepEqual(calls, [])
  })

  it('refuses to destroy the management interface', async () => {
    const { calls, destroy } = createFakeXapi({ management: true, VLAN_master_of: 'OpaqueRef:vlan' })
    await assert.rejects(destroy(), error => incorrectState.is(error))
    assert.deepEqual(calls, [])
  })

  it('destroys the VLAN of a VLAN PIF', async () => {
    const { calls, destroy } = createFakeXapi({ VLAN_master_of: 'OpaqueRef:vlan' })
    await destroy()
    assert.deepEqual(calls, [['VLAN.destroy', 'OpaqueRef:vlan']])
  })

  it('destroys the bond of a bond PIF', async () => {
    const { calls, destroy } = createFakeXapi({ bond_master_of: ['OpaqueRef:bond'] })
    await destroy()
    assert.deepEqual(calls, [['Bond.destroy', 'OpaqueRef:bond']])
  })

  it('unplugs the PIF and destroys the tunnel of a tunnel PIF', async () => {
    const { calls, destroy } = createFakeXapi({ tunnel_access_PIF_of: ['OpaqueRef:tunnel'] })
    await destroy()
    assert.deepEqual(calls, [
      ['PIF.unplug', PIF_REF],
      ['tunnel.destroy', 'OpaqueRef:tunnel'],
    ])
  })

  it('refuses to destroy an unsupported virtual PIF', async () => {
    const { calls, destroy } = createFakeXapi()
    await assert.rejects(destroy(), error => incorrectState.is(error))
    assert.deepEqual(calls, [])
  })
})
