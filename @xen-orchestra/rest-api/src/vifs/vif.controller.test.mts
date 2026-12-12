import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { invalidParameters } from 'xo-common/api-errors.js'
import type { EditVifProps } from '@vates/types'

import { VifController } from './vif.controller.mjs'
import type { RestApi } from '../rest-api/rest-api.mjs'

// vif-1 sits on a network whose PIF has a VLAN, where XAPI refuses trunks; vif-2 has no `trunks`, as on a pool
// without VLAN filtering
const objects: Record<string, object> = {
  'network-1': { id: 'network-1', $pool: 'pool-1', PIFs: ['pif-1'] },
  'network-2': { id: 'network-2', $pool: 'pool-2', PIFs: [] },
  'pif-1': { id: 'pif-1', vlan: 20 },
  'vif-1': { id: 'vif-1', $network: 'network-1', $pool: 'pool-1', trunks: [] },
  'vif-2': { id: 'vif-2', $network: 'network-2', $pool: 'pool-2' },
  'vm-1': { id: 'vm-1', $pool: 'pool-1' },
}

// what XAPI answers to a trunks call on a pool without VLAN filtering
const methodUnknown = Object.assign(new Error('MESSAGE_METHOD_UNKNOWN'), { code: 'MESSAGE_METHOD_UNKNOWN' })

function createController({ callError }: { callError?: Error } = {}) {
  const xapiCalls: unknown[] = []
  const record =
    (method: string) =>
    async (...args: unknown[]) => {
      xapiCalls.push([method, ...args])
    }
  const restApi = {
    getObject: (id: string) => objects[id],
    getXapiObject: () => ({
      $call: async (...args: unknown[]) => {
        xapiCalls.push(['$call', ...args])
        if (callError !== undefined) {
          throw callError
        }
      },
    }),
    xoApp: {
      allocIpAddresses: record('allocIpAddresses'),
      getXapi: () => ({ editVif: record('editVif'), VIF_create: record('VIF_create') }),
    },
  } as unknown as RestApi
  // the alarm service is not used by these routes
  const controller = new VifController(restApi, {} as never)
  return { controller, xapiCalls }
}

describe('VifController trunks', () => {
  it('refuses trunks on a network with a VLAN before any XAPI call', async () => {
    const { controller, xapiCalls } = createController()

    await assert.rejects(controller.updateVif('vif-1', { trunks: [10] }), invalidParameters.is)
    await assert.rejects(controller.putVifTrunk('vif-1', 10), invalidParameters.is)
    await assert.rejects(
      controller.createVif({ networkId: 'network-1', vmId: 'vm-1', trunks: [10] }),
      invalidParameters.is
    )

    assert.deepEqual(xapiCalls, [])
  })

  it('refuses a PATCH of the trunks on a pool without VLAN filtering before any XAPI call', async () => {
    const { controller, xapiCalls } = createController()

    await assert.rejects(controller.updateVif('vif-2', { trunks: [] }), invalidParameters.is)

    assert.deepEqual(xapiCalls, [])
  })

  it('answers 422 when XAPI does not know the trunks method of PUT and DELETE', async () => {
    const { controller, xapiCalls } = createController({ callError: methodUnknown })

    await assert.rejects(controller.putVifTrunk('vif-2', 10), invalidParameters.is)
    await assert.rejects(controller.deleteVifTrunk('vif-2', 10), invalidParameters.is)

    assert.deepEqual(xapiCalls, [
      ['$call', 'add_trunks', 10],
      ['$call', 'remove_trunks', 10],
    ])
  })

  it('rethrows any other error of the trunks method', async () => {
    const error = Object.assign(new Error('HANDLE_INVALID'), { code: 'HANDLE_INVALID' })
    const { controller } = createController({ callError: error })

    await assert.rejects(controller.deleteVifTrunk('vif-2', 10), error)
  })

  it('clears trunks on a network with a VLAN', async () => {
    const { controller, xapiCalls } = createController()

    await controller.updateVif('vif-1', { trunks: [] })

    assert.equal(xapiCalls.length, 1)
    const [method, vifId, props] = xapiCalls[0] as [string, string, EditVifProps]
    assert.equal(method, 'editVif')
    assert.equal(vifId, 'vif-1')
    assert.deepEqual(props.trunks, [])
  })
})
