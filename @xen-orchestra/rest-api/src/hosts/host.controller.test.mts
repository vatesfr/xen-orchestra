import assert from 'node:assert/strict'
import { IncomingMessage } from 'node:http'
import { Socket } from 'node:net'
import { describe, it } from 'node:test'
import { incorrectState } from 'xo-common/api-errors.js'
import type { Express, Request as ExRequest } from 'express'

import { BASE_URL } from '../helpers/utils.helper.mjs'
import { routeUpgrades } from '../helpers/websocket.helper.mjs'
import { HostController } from './host.controller.mjs'
import type { RestApi } from '../rest-api/rest-api.mjs'

const head = Buffer.from('head')
const user = { id: 'user-1', name: 'alice' }

// the control domain of host-2 is unknown, e.g. its VM is not loaded yet
const hosts: Record<string, object> = {
  'host-1': { id: 'host-1', controlDomain: 'dom0-1' },
  'host-2': { id: 'host-2' },
}

// an upgrade forwarded by xo-server: `routeUpgrades` hands it to express, which calls the route
async function upgrade(route: (req: ExRequest) => Promise<void>) {
  let onUpgrade!: (req: IncomingMessage, socket: Socket, head: Buffer) => void
  let routed!: Promise<void>
  const express = Object.assign((req: ExRequest) => void (routed = route(req)), {
    on: (_event: string, listener: typeof onUpgrade) => void (onUpgrade = listener),
  })
  routeUpgrades(express as unknown as Express)

  const socket = new Socket()
  const req = Object.assign(new IncomingMessage(socket), { url: `${BASE_URL}/hosts/host-1/console` })
  onUpgrade(req, socket, head)
  await routed
  return { req, socket }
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

    const { req, socket } = await upgrade(req => controller.openHostConsole(req, 'host-1'))

    assert.deepEqual(opened, [['dom0-1', { socket, head, req, user, ip: '' }]])
  })

  it('refuses a host whose control domain is unknown (409) before opening anything', async () => {
    const { controller, opened } = createController()

    await assert.rejects(
      upgrade(req => controller.openHostConsole(req, 'host-2')),
      incorrectState.is
    )

    assert.deepEqual(opened, [])
  })
})
