import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer, request, type IncomingMessage, type Server } from 'node:http'
import type { AddressInfo, Socket } from 'node:net'
import { after, before, describe, it } from 'node:test'
import express, { type NextFunction, type Request, type Response } from 'express'

import { ApiError } from './error.helper.mjs'
import { BASE_URL } from './utils.helper.mjs'
import { routeUpgrades, upgradeRequest } from './websocket.helper.mjs'

describe('WebSocket upgrades', () => {
  let server: Server
  let port: number

  before(async () => {
    const app = express()
    routeUpgrades(app)

    // like a console route: tsoa then writes the success status of the route
    app.get(`${BASE_URL}/echo`, async (req: Request, res: Response, next: NextFunction) => {
      try {
        await upgradeRequest(req, async ({ socket }) => {
          socket.write('HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: echo\r\n\r\n')
          socket.pipe(socket)
        })
        res.status(101).end()
      } catch (error) {
        next(error)
      }
    })
    // like the ACL middleware
    app.get(`${BASE_URL}/forbidden`, () => {
      throw new ApiError('not enough privileges', 403)
    })
    app.use((error: ApiError, _req: Request, res: Response, _next: NextFunction) => {
      res.status(error.status).json({ error: error.message })
    })

    server = createServer(app)
    // like xo-server
    server.on('upgrade', (req, socket, head) => app.emit('upgrade', req, socket, head))
    server.listen(0)
    await once(server, 'listening')
    port = (server.address() as AddressInfo).port
  })

  after(() => server.close())

  // resolves with the socket if the upgrade is accepted, rejects if it gets no answer: an option `timeout` of the test
  // would not do, the socket left open would keep the test run hanging
  const upgrade = (path: string, base = BASE_URL) =>
    new Promise<{ response: IncomingMessage; socket?: Socket; head?: Buffer }>((resolve, reject) => {
      const req = request({ port, path: base + path, headers: { connection: 'Upgrade', upgrade: 'echo' } })
        .on('upgrade', (response, socket, head) => resolve({ response, socket, head }))
        .on('response', response => resolve({ response }))
        .on('error', reject)
      req.setTimeout(1e3, () => req.destroy(new Error('the upgrade got no answer'))).end()
    })

  it('hands the socket over to the route, without sending the response of the route', async () => {
    const { response, socket, head } = await upgrade('/echo')
    assert.equal(response.statusCode, 101)

    socket!.end('ping')
    let data = head!.toString()
    for await (const chunk of socket!) {
      data += chunk
    }
    assert.equal(data, 'ping')
  })

  it('sends the error of a refused upgrade, then closes the connection', async () => {
    const { response } = await upgrade('/forbidden')
    assert.equal(response.statusCode, 403)
    assert.equal(response.headers.connection, 'close')

    let body = ''
    for await (const chunk of response) {
      body += chunk
    }
    assert.deepEqual(JSON.parse(body), { error: 'not enough privileges' })
  })

  it('refuses a request which is not an upgrade', async () => {
    const response = await fetch(`http://localhost:${port}${BASE_URL}/echo`)
    assert.equal(response.status, 426)
    assert.equal(response.headers.get('upgrade'), 'websocket')
  })

  it('routes an upgrade whatever the case of the URL, like express', async () => {
    const { response, socket } = await upgrade('/echo', BASE_URL.toUpperCase())
    assert.equal(response.statusCode, 101)
    socket!.destroy()
  })
})
