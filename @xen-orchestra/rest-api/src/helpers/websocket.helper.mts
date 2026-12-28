import type { EventEmitter } from 'node:events'
import { ServerResponse, type IncomingMessage } from 'node:http'
import type { Socket } from 'node:net'
import { createLogger } from '@xen-orchestra/log'
import type { Express, Request } from 'express'

import { ApiError } from './error.helper.mjs'
import { BASE_URL } from './utils.helper.mjs'

const log = createLogger('xo:rest-api:websocket-helper')

type Upgrade = { socket: Socket; head: Buffer }

const UPGRADES = new WeakMap<IncomingMessage, Upgrade & { res: ServerResponse }>()

// A WebSocket upgrade is routed like a GET request, to go through the same authentication, CSRF and ACL checks.
// The response is only written if the upgrade is refused: an error, or a route which does not call `upgradeRequest`.
export function routeUpgrades(express: Express) {
  // xo-server forwards the `upgrade` events of its web server to express
  ;(express as unknown as EventEmitter).on('upgrade', (req: IncomingMessage, socket: Socket, head: Buffer) => {
    // like the routes of express, which are case-insensitive
    if (!req.url?.toLowerCase().startsWith(`${BASE_URL}/`)) {
      return
    }

    socket.on('error', error => log.debug('error from the upgraded socket', { error }))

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
    // required by RFC 9110 for a 426, with the `upgrade` option of `Connection` for `Upgrade` itself
    req.res?.setHeader('Connection', 'Upgrade').setHeader('Upgrade', 'websocket')
    throw new ApiError('WebSocket upgrade expected', 426)
  }

  const { socket, head, res } = upgrade
  await handleUpgrade({ socket, head })

  // the socket now belongs to the WebSocket: what tsoa writes to the response must not be sent
  res.detachSocket(socket)
}
