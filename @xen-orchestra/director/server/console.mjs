// Console websocket relay: the browser opens /api/console/<vmId> on Director, Director opens XO's console with the
// user's own token in the Authorization header (a browser cannot set it on a websocket). XO checks the privilege.
import WebSocket, { WebSocketServer } from 'ws'

import { getSession } from './auth.mjs'
import { config } from './config.mjs'

const PATH_RE = /^\/api\/console\/([0-9a-f-]{36})$/

export function attachConsoleRelay(server) {
  const wss = new WebSocketServer({ noServer: true })

  server.on('upgrade', async (req, socket, head) => {
    const match = PATH_RE.exec(new URL(req.url, 'http://x').pathname)
    if (match === null) {
      return socket.destroy()
    }
    const session = await getSession(req).catch(() => undefined)
    if (session === undefined) {
      socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n')
      return socket.destroy()
    }

    const protocols = (req.headers['sec-websocket-protocol'] ?? '')
      .split(',')
      .map(p => p.trim())
      .filter(Boolean)
    const upstream = new WebSocket(`${config.xo.url.replace(/^http/, 'ws')}/api/consoles/${match[1]}`, protocols, {
      headers: { authorization: `Bearer ${session.accessToken}` },
    })
    upstream.binaryType = 'nodebuffer'

    upstream.once('unexpected-response', () => {
      socket.write('HTTP/1.1 403 Forbidden\r\n\r\n')
      socket.destroy()
    })
    upstream.once('error', () => socket.destroy())
    upstream.once('open', () => {
      wss.handleUpgrade(req, socket, head, client => {
        client.on(
          'message',
          (data, isBinary) => upstream.readyState === WebSocket.OPEN && upstream.send(data, { binary: isBinary })
        )
        upstream.on(
          'message',
          (data, isBinary) => client.readyState === WebSocket.OPEN && client.send(data, { binary: isBinary })
        )
        client.on('close', () => upstream.close())
        upstream.on('close', () => client.close())
      })
    })
  })
}
