import { IncomingMessage } from 'node:http'
import { Socket } from 'node:net'
import type { Express, Request as ExRequest } from 'express'

import { BASE_URL } from './utils.helper.mjs'
import { routeUpgrades } from './websocket.helper.mjs'

// an upgrade forwarded by xo-server: `routeUpgrades` hands it to express, which calls the route
export async function upgrade(path: string, route: (req: ExRequest) => Promise<void>) {
  let onUpgrade!: (req: IncomingMessage, socket: Socket, head: Buffer) => void
  let routed!: Promise<void>
  const express = Object.assign((req: ExRequest) => void (routed = route(req)), {
    on: (_event: string, listener: typeof onUpgrade) => void (onUpgrade = listener),
  })
  routeUpgrades(express as unknown as Express)

  const head = Buffer.from('head')
  const socket = new Socket()
  const req = Object.assign(new IncomingMessage(socket), { url: `${BASE_URL}${path}` })
  onUpgrade(req, socket, head)
  await routed
  return { req, socket, head }
}
