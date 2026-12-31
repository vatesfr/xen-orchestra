import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { incorrectState } from 'xo-common/api-errors.js'

import { upgrade } from '../helpers/test.helper.mjs'
import { HostController } from './host.controller.mjs'
import type { RestApi } from '../rest-api/rest-api.mjs'

const user = { id: 'user-1', name: 'alice' }

// the control domain of host-2 is unknown, e.g. its VM is not loaded yet
const hosts: Record<string, object> = {
  'host-1': { id: 'host-1', controlDomain: 'dom0-1' },
  'host-2': { id: 'host-2' },
}

function createController() {
  const opened: unknown[] = []
  const restApi = {
    getCurrentUser: () => user,
    getObject: (id: string) => hosts[id],
    xoApp: { openConsole: async (...args: unknown[]) => void opened.push(args) },
  } as unknown as RestApi
  return { controller: new HostController(restApi, {} as never, {} as never), opened }
}

describe('HostController.openHostConsole', () => {
  it('opens the console of the control domain of the host on the upgraded socket', async () => {
    const { controller, opened } = createController()

    const { req, socket, head } = await upgrade('/hosts/host-1/console', req =>
      controller.openHostConsole(req, 'host-1')
    )

    assert.deepEqual(opened, [['dom0-1', { socket, head, req, user, ip: '' }]])
  })

  it('refuses a host whose control domain is unknown (409) before opening anything', async () => {
    const { controller, opened } = createController()

    await assert.rejects(
      upgrade('/hosts/host-2/console', req => controller.openHostConsole(req, 'host-2')),
      incorrectState.is
    )

    assert.deepEqual(opened, [])
  })
})
