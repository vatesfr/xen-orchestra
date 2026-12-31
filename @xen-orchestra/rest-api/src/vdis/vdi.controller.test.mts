import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import type { RestApi } from '../rest-api/rest-api.mjs'
import { VdiController } from './vdi.controller.mjs'

describe('VdiController.createVdi', () => {
  function createController() {
    const calls: unknown[] = []
    const $xapi = {
      VDI_create: async (params: unknown) => {
        calls.push(params)
        return 'OpaqueRef:vdi'
      },
      call: async () => 'vdi-uuid',
    }
    const restApi = { getXapiObject: () => ({ $ref: 'OpaqueRef:sr', $xapi }) } as unknown as RestApi
    return { calls, controller: new VdiController(restApi, {} as never, {} as never) }
  }

  for (const [label, body] of [
    ['size', { size: 100 }],
    ['the deprecated virtual_size', { virtual_size: 100 }],
  ] as const) {
    it(`uses ${label}`, async () => {
      const { calls, controller } = createController()

      assert.deepEqual(await controller.createVdi({ srId: 'sr', name_label: 'vdi', ...body }), { id: 'vdi-uuid' })
      assert.deepEqual(calls, [{ name_label: 'vdi', SR: 'OpaqueRef:sr', virtual_size: 100 }])
    })
  }
})
