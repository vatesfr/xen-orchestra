import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { set } from './network.mjs'

describe('network.set', function () {
  it('edits the XAPI network with the mapped fields, mtu arriving as MTU', async function () {
    const network = { id: 'xo-network-1', _xapiRef: 'OpaqueRef:network' }
    const calls = []
    const app = {
      getXapi: obj => ({
        network_edit: async (ref, fields) => calls.push({ obj, ref, fields }),
      }),
    }

    await set.call(app, {
      network,
      automatic: true,
      defaultIsLocked: false,
      mtu: 9000,
      name_description: 'desc',
      name_label: 'label',
      nbd: true,
      insecureNbd: false,
    })

    assert.deepEqual(calls, [
      {
        obj: network,
        ref: 'OpaqueRef:network',
        fields: {
          automatic: true,
          defaultIsLocked: false,
          insecureNbd: false,
          MTU: 9000,
          name_description: 'desc',
          name_label: 'label',
          nbd: true,
        },
      },
    ])
  })
})
