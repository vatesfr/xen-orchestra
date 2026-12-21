import assert from 'node:assert/strict'
import { IncomingMessage } from 'node:http'
import { Socket } from 'node:net'
import { describe, it } from 'node:test'
import type { Express, Request as ExRequest } from 'express'

import { BASE_URL } from '../helpers/utils.helper.mjs'
import { routeUpgrades } from '../helpers/websocket.helper.mjs'
import { VmController } from './vm.controller.mjs'
import type { RestApi } from '../rest-api/rest-api.mjs'

const head = Buffer.from('head')
const user = { id: 'user-1', name: 'alice' }

// an upgrade forwarded by xo-server: `routeUpgrades` hands it to express, which calls the route
async function upgrade(route: (req: ExRequest) => Promise<void>) {
  let onUpgrade!: (req: IncomingMessage, socket: Socket, head: Buffer) => void
  let routed!: Promise<void>
  const express = Object.assign((req: ExRequest) => void (routed = route(req)), {
    on: (_event: string, listener: typeof onUpgrade) => void (onUpgrade = listener),
  })
  routeUpgrades(express as unknown as Express)

  const socket = new Socket()
  const req = Object.assign(new IncomingMessage(socket), { url: `${BASE_URL}/vms/vm-1/console` })
  onUpgrade(req, socket, head)
  await routed
  return { req, socket }
}

describe('VmController.openVmConsole', () => {
  it('opens the console of the VM on the upgraded socket', async () => {
    const opened: unknown[] = []
    const restApi = {
      getCurrentUser: () => user,
      xoApp: { openConsole: async (...args: unknown[]) => void opened.push(args) },
    } as unknown as RestApi
    const controller = new VmController(restApi, {} as never, {} as never)

    const { req, socket } = await upgrade(req => controller.openVmConsole(req, 'vm-1'))

    assert.deepEqual(opened, [['vm-1', { socket, head, req, user, ip: '' }]])
  })
})
