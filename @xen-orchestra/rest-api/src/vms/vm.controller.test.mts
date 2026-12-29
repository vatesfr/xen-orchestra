import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { upgrade } from '../helpers/test.helper.mjs'
import { VmController } from './vm.controller.mjs'
import type { RestApi } from '../rest-api/rest-api.mjs'

const user = { id: 'user-1', name: 'alice' }

describe('VmController.openVmConsole', () => {
  it('opens the console of the VM on the upgraded socket', async () => {
    const opened: unknown[] = []
    const restApi = {
      getCurrentUser: () => user,
      xoApp: { openConsole: async (...args: unknown[]) => void opened.push(args) },
    } as unknown as RestApi
    const controller = new VmController(restApi, {} as never, {} as never)

    const { req, socket, head } = await upgrade('/vms/vm-1/console', req => controller.openVmConsole(req, 'vm-1'))

    assert.deepEqual(opened, [['vm-1', { socket, head, req, user, ip: '' }]])
  })
})
