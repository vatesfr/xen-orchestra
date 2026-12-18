import type { EventEmitter } from 'node:events'
import { ServerResponse, type IncomingMessage } from 'node:http'
import type { Socket } from 'node:net'
import type { Express, Request } from 'express'

import { ApiError } from './error.helper.mjs'
import { BASE_URL } from './utils.helper.mjs'

type Upgrade = { socket: Socket; head: Buffer }

const UPGRADES = new WeakMap<IncomingMessage, Upgrade & { res: ServerResponse }>()

// A WebSocket upgrade is routed like a GET request, to go through the same authentication, CSRF and ACL checks.
// The response is only written if the upgrade is refused: an error, or a route which does not call `upgradeRequest`.
export function routeUpgrades(express: Express) {
  // xo-server forwards the `upgrade` events of its web server to express
  ;(express as unknown as EventEmitter).on('upgrade', (req: IncomingMessage, socket: Socket, head: Buffer) => {
    if (!req.url?.startsWith(`${BASE_URL}/`)) {
      return
    }

    const res = new ServerResponse(req)
    res.assignSocket(socket)
    res.shouldKeepAlive = false
    res.on('finish', () => socket.end())

    UPGRADES.set(req, { socket, head, res })
    express(req, res)
  })
}

export async function upgradeRequest(req: Request, handleUpgrade: (upgrade: Upgrade) => Promise<void>) {
  const upgrade = UPGRADES.get(req)
  if (upgrade === undefined) {
    throw new ApiError('WebSocket upgrade expected', 426)
  }

  await handleUpgrade(upgrade)

  // the socket now belongs to the WebSocket: what tsoa writes to the response must not be sent
  upgrade.res.detachSocket(upgrade.socket)
}
