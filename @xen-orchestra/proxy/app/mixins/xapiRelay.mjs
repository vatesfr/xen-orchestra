// XAPI relay: bandwidth-frugal alternative to the HTTP proxy (CONNECT tunnel)
// for XO instances which reach a pool through this proxy over a slow link.
//
// Counterpart of the `xo-proxy` transport of xen-api, see
// xen-api/transports/_relay.mjs for the wire format.

import { Agent, request } from 'undici'
import { randomBytes } from 'node:crypto'
import { createLogger } from '@xen-orchestra/log'
import { parseBasicAuth } from '@xen-orchestra/mixins/_parseBasicAuth.mjs'
import { WebSocketServer } from 'ws'

import {
  C_ACK,
  C_CALL,
  C_HELLO,
  C_RRD,
  C_SUBSCRIBE,
  legendHash,
  MAX_IN_FLIGHT,
  Channel,
  diff,
  E_TRANSPORT,
  E_UNSUPPORTED,
  E_XAPI,
  getAllRecordsClass,
  RELAY_PATH,
  S_ERROR,
  S_EVENTS,
  S_HELLO,
  S_RESULT,
  S_SUB_ERROR,
} from 'xen-api/transports/_relay.mjs'

const { debug, warn } = createLogger('xo:proxy:xapiRelay')

const clamp = (value, min, max, def) => {
  value = Number(value)
  return Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : def
}

class RpcError {
  constructor(payload) {
    this.payload = payload
  }
}

const MAX_UNDO_LOG = 10e3

// maximum number of previous object states kept to rewind unacknowledged messages
const MAX_UNDO_REFS = 100e3

const MAX_RRD_FILTERS = 16

// A session survives its WebSocket for `resumeTimeout`: the event loop keeps
// running and changes accumulate, so that a client coming back after a link
// failure only receives the net difference instead of refetching everything.
class RelaySession {
  key = randomBytes(12).toString('base64url')
  onExpire = undefined

  #abortSubscription
  #channel
  #dispatcher
  #expireTimer
  #resumeTimeout
  #subId
  #subSessionId
  #origin
  #url
  #ws

  // compiled metric filters of C_RRD, by their serialized patterns
  #rrdFilters = new Map()

  // number of messages sent to the client since the beginning of the session
  #sent = 0

  // for each sent message which changed what the client knows:
  // { seq, undo: Map(ref → entry known by the client before this message) }
  //
  // used to rewind messages the client never received
  #undoLog = []
  #undoRefs = 0

  // compressed bytes of the current connection acknowledged by the client
  #ackedWire = 0
  #undoLogStart = 0 // messages up to this seq can no longer be rewound

  // ref → { c: class, s: snapshot, e: delivered by an event }
  //
  // current state of the pool
  #shadow = new Map()

  // ref → entry known by the client (or undefined) for objects changed since last flush
  #pending = new Map()

  // `valid_ref_counts` of the last event.from, and what the client knows of it
  #counts = {}
  #sentCounts = {}

  constructor({ target, plain, insecure, resumeTimeout }) {
    this.target = target
    this.#origin = plain ? 'http://' : 'https://'
    this.#url = `${this.#origin}${target}/jsonrpc`
    this.#resumeTimeout = resumeTimeout
    this.#dispatcher = new Agent({
      allowH2: false,
      bodyTimeout: 0,
      headersTimeout: 0,
      connect: { minVersion: 'TLSv1', rejectUnauthorized: !insecure },
    })
  }

  // `received` is the number of messages the client got on the previous connection
  attach(ws, { level, windowLog, ping }, received) {
    clearTimeout(this.#expireTimer)
    this.#ws?.terminate()
    this.#ws = ws

    this.#ackedWire = 0

    const resumed = received !== undefined
    if (resumed) {
      // rewind what was sent but never received, most recent first so that
      // the oldest known state wins
      const log = this.#undoLog
      const pending = this.#pending
      for (let i = log.length - 1; i >= 0 && log[i].seq > received; --i) {
        for (const [ref, before] of log[i].undo) {
          pending.set(ref, before)
        }
      }
      log.length = 0
      this.#undoRefs = 0
      this.#sent = received
      this.#sentCounts = {}
      this.#undoLogStart = received
    }

    const channel = (this.#channel = new Channel(ws, {
      level,
      windowLog,
      onMessage: message => this.#onMessage(message),
      onError: error => {
        warn('channel error', { error })
        ws.terminate()
      },
    }))
    ws.on('close', () => {
      debug('connection closed', {
        target: this.target,
        sentRaw: channel.sentRaw,
        sentWire: channel.sentWire,
        receivedRaw: channel.receivedRaw,
        receivedWire: channel.receivedWire,
      })
      channel.close()
      if (this.#ws === ws) {
        this.#ws = undefined
        this.#channel = undefined
        if (this.#resumeTimeout > 0 && this.#abortSubscription !== undefined) {
          this.#expireTimer = setTimeout(() => this.destroy(), this.#resumeTimeout)
        } else {
          this.destroy()
        }
      }
    })
    ws.on('error', error => warn('WebSocket error', { error }))

    // the client pings when it has nothing to say: a client which stays silent
    // for 1.25 to 2.5 intervals is a dead link
    if (ping > 0) {
      let alive = true
      const markAlive = () => {
        alive = true
      }
      ws.on('message', markAlive)
      ws.on('ping', markAlive)
      const timer = setInterval(() => {
        if (!alive) {
          return ws.terminate()
        }
        alive = false
      }, ping * 1.25)
      ws.once('close', () => clearInterval(timer))
    }

    channel.send([S_HELLO, this.key, resumed, this.#resumeTimeout])
    if (resumed) {
      this.#flush()
    }
  }

  canResume(received) {
    return received >= this.#undoLogStart && received <= this.#sent
  }

  destroy() {
    clearTimeout(this.#expireTimer)
    this.#abortSubscription?.abort()
    this.#abortSubscription = undefined
    this.#ws?.terminate()
    this.#dispatcher.destroy().catch(Function.prototype)
    this.onExpire?.()
  }

  // returns false if there is no client to send to
  #send(message, undo) {
    const channel = this.#channel
    if (channel === undefined) {
      return false
    }
    const seq = ++this.#sent
    if (undo !== undefined) {
      const log = this.#undoLog
      log.push({ seq, undo })
      this.#undoRefs += undo.size
      while (log.length > MAX_UNDO_LOG || (this.#undoRefs > MAX_UNDO_REFS && log.length > 1)) {
        const entry = log.shift()
        this.#undoRefs -= entry.undo.size
        this.#undoLogStart = entry.seq
      }
    }
    channel.send(message)
    return true
  }

  #ack(received, receivedWire) {
    const log = this.#undoLog
    let i = 0
    while (i < log.length && log[i].seq <= received) {
      this.#undoRefs -= log[i].undo.size
      ++i
    }
    log.splice(0, i)
    this.#undoLogStart = Math.max(this.#undoLogStart, received)

    if (receivedWire !== undefined) {
      this.#ackedWire = receivedWire

      // events may have been held back, see #flush
      this.#flush()
    }
  }

  async #xapiCall(method, params, signal) {
    const res = await request(this.#url, {
      body: JSON.stringify({ jsonrpc: '2.0', id: 0, method, params }),
      dispatcher: this.#dispatcher,
      headers: { accept: 'application/json', 'content-type': 'application/json' },
      method: 'POST',
      signal,
    })
    if (((res.statusCode / 100) | 0) !== 2) {
      res.body.dump().catch(Function.prototype)
      throw new Error('unexpect statusCode ' + res.statusCode)
    }
    if (res.headers['content-type'] !== 'application/json') {
      res.body.dump().catch(Function.prototype)
      throw new RpcError({ k: E_UNSUPPORTED })
    }
    const response = await res.body.json()
    if (response.error !== undefined) {
      throw new RpcError({ k: E_XAPI, e: response.error })
    }
    return response.result
  }

  #onMessage(message) {
    const type = message[0]
    if (type === C_CALL) {
      this.#call(message[1], message[2], message[3])
    } else if (type === C_SUBSCRIBE) {
      this.#subscribe(message[1], message[2], clamp(message[3], 0, 60e3, 200))
    } else if (type === C_ACK) {
      this.#ack(message[1], message[2])
    } else if (type === C_RRD) {
      this.#rrd(message[1], message[2], message[3])
    }
  }

  // `rrd_updates` of a host, reduced to the requested metrics
  //
  // See C_RRD for the incremental mode.
  async #rrd(id, sessionId, { address, legend: knownLegend, metrics, since, start, step }) {
    let json
    try {
      const key = JSON.stringify(metrics)
      let filter = this.#rrdFilters.get(key)
      if (filter === undefined) {
        filter = {}
        for (const type of Object.keys(metrics)) {
          filter[type] = new RegExp(metrics[type].map(source => `(?:${source})`).join('|'))
        }
        if (this.#rrdFilters.size >= MAX_RRD_FILTERS) {
          this.#rrdFilters.clear()
        }
        this.#rrdFilters.set(key, filter)
      }

      const fetch = async start => {
        const query = new URLSearchParams({
          cf: 'AVERAGE',
          host: 'true',
          interval: step,
          json: 'true',
          session_id: sessionId,
          start,
        })
        const res = await request(`${this.#origin}${address}/rrd_updates?${query}`, {
          dispatcher: this.#dispatcher,
        })
        if (((res.statusCode / 100) | 0) !== 2) {
          res.body.dump().catch(Function.prototype)
          throw new Error('rrd_updates: unexpected statusCode ' + res.statusCode)
        }
        const json = await res.body.json()

        const { legend } = json.meta
        const kept = []
        for (let i = 0; i < legend.length; ++i) {
          // AVERAGE:<type>:<uuid>:<metric>
          const parts = legend[i].split(':')
          if (filter[parts[1]]?.test(parts.slice(3).join(':'))) {
            kept.push(i)
          }
        }
        json.meta.legend = kept.map(i => legend[i])
        for (const row of json.data) {
          const { values } = row
          row.values = kept.map(i => values[i])
        }
        return json
      }

      if (since !== undefined) {
        // only the rows the client does not have, as long as the columns and
        // the granularity are the ones it knows
        json = await fetch(since)
        if (legendHash(json.meta.legend) === knownLegend && +json.meta.step === +step && json.data.length !== 0) {
          delete json.meta.legend
          json.incremental = true
        } else {
          json = undefined
        }
      }
      if (json === undefined) {
        json = await fetch(start)
      }
    } catch (error) {
      return this.#send([S_ERROR, id, this.#serializeError(error)])
    }
    this.#send([S_RESULT, id, json])
  }

  #serializeError(error) {
    return error instanceof RpcError ? error.payload : { k: E_TRANSPORT, m: error.message, c: error.code }
  }

  async #call(id, method, params) {
    if (method === 'session.logout' && params[0] === this.#subSessionId) {
      // the client is leaving: nothing to follow any more, and no reason to
      // outlive the connection
      this.#abortSubscription?.abort()
      this.#abortSubscription = this.#subSessionId = undefined
    }

    let result
    try {
      result = await this.#xapiCall(method, params)
    } catch (error) {
      return this.#send([S_ERROR, id, this.#serializeError(error)])
    }

    if (this.#channel === undefined) {
      // the client is gone, it has already failed this call
      return
    }

    let undo
    const cls = getAllRecordsClass(method)
    if (cls !== undefined && result !== null && typeof result === 'object') {
      // The client is about to learn these records: they become the base of
      // future deltas, but they are not flagged as delivered by an event: we
      // cannot know what the consumer does with them.
      //
      // Pending changes are relative to what the client knew before: they
      // must be sent first, whatever the state of the link.
      this.#flush(true)
      undo = new Map()
      const shadow = this.#shadow
      for (const ref of Object.keys(result)) {
        undo.set(ref, shadow.get(ref))
        shadow.set(ref, { c: cls, s: result[ref], e: false })
      }
    }
    this.#send([S_RESULT, id, result], undo)
  }

  async #subscribe(id, [sessionId, types, token, timeout], debounce) {
    this.#abortSubscription?.abort()
    const controller = (this.#abortSubscription = new AbortController())
    const { signal } = controller

    // changes of the previous subscription must reach the client before the
    // ones of the new one
    this.#flush(true)
    this.#subId = id
    this.#subSessionId = sessionId
    this.#counts = this.#sentCounts = {}

    // A new subscription means that the consumer starts again from what it
    // has just fetched: nothing can be considered as already delivered by an
    // event, otherwise an unchanged object would be missing from its first
    // response (which matters if it treats that response as exhaustive).
    for (const entry of this.#shadow.values()) {
      entry.e = false
    }

    while (true) {
      let result
      try {
        result = await this.#xapiCall('event.from', [sessionId, types, token, timeout], signal)
      } catch (error) {
        if (!signal.aborted) {
          this.#abortSubscription = undefined
          this.#flush(true)
          if (!this.#send([S_SUB_ERROR, id, this.#serializeError(error)])) {
            // nobody to tell: the client will have to start from scratch
            this.destroy()
          }
        }
        return
      }
      if (signal.aborted) {
        return
      }

      token = result.token
      this.#counts = result.valid_ref_counts ?? {}

      const shadow = this.#shadow
      const pending = this.#pending
      for (const event of result.events) {
        const { ref } = event
        if (!pending.has(ref)) {
          pending.set(ref, shadow.get(ref))
        }
        if (event.operation === 'del') {
          shadow.delete(ref)
        } else {
          shadow.set(ref, { c: event.class, s: event.snapshot, e: true })
        }
      }
      this.#flush()

      // same pace as the event loop of xen-api: events are grouped the same
      // way as without relay, and it is tuned with the same setting
      if (debounce > 0) {
        await new Promise(resolve => setTimeout(resolve, debounce))
        if (signal.aborted) {
          return
        }
      }
    }
  }

  // sends the net difference between what the client knows and the current state
  #flush(force = false) {
    const pending = this.#pending
    const channel = this.#channel
    if (channel === undefined) {
      // without client, changes keep accumulating
      return
    }
    if (!force && channel.sentWire - this.#ackedWire > MAX_IN_FLIGHT) {
      // The link is slower than the pool changes: instead of queueing events,
      // let them accumulate in `#pending` where they collapse into a net
      // difference, bounded by the size of the pool. #ack will flush them.
      return
    }
    const counts = this.#sentCounts === this.#counts ? undefined : diff(this.#sentCounts, this.#counts)
    this.#sentCounts = this.#counts
    if (pending.size === 0 && counts === undefined) {
      return
    }

    const shadow = this.#shadow
    const changes = []
    for (const [ref, base] of pending) {
      const current = shadow.get(ref)
      if (current === undefined) {
        if (base !== undefined) {
          changes.push([ref])
        }
      } else if (base === undefined) {
        changes.push([ref, current.c, current.s])
      } else {
        const patch = diff(base.s, current.s)
        if (patch !== undefined) {
          changes.push([ref, patch])
        } else if (!base.e) {
          // unchanged but never delivered by an event
          changes.push([ref, 0])
        }
      }
    }
    this.#pending = new Map()

    if (changes.length !== 0 || counts !== undefined) {
      this.#send(
        counts === undefined ? [S_EVENTS, this.#subId, changes] : [S_EVENTS, this.#subId, changes, counts],
        pending
      )
    }
  }
}

export default class XapiRelay {
  constructor(app, { httpServer }) {
    if (httpServer === undefined) {
      return
    }

    const wss = new WebSocketServer({ noServer: true, perMessageDeflate: false })
    const sessions = new Map()

    httpServer.on('upgrade', async (req, socket, head) => {
      if (!req.url.startsWith(RELAY_PATH)) {
        return
      }

      try {
        const credentials = parseBasicAuth(req.headers.authorization)
        if (credentials === undefined || (await app.authentication.findProfile(credentials)) === undefined) {
          return socket.end('HTTP/1.1 401 Unauthorized\r\nwww-authenticate: Basic realm="proxy"\r\n\r\n')
        }

        const { searchParams } = new URL(req.url, 'http://localhost')
        const target = searchParams.get('target')
        if (target === null) {
          return socket.end('HTTP/1.1 400 Bad Request\r\n\r\n')
        }

        const defaults = app.config.getOptional('xapiRelay') ?? {}
        const opts = {
          target,
          plain: searchParams.has('plain'),
          insecure: searchParams.has('insecure'),
          level: clamp(searchParams.get('level') ?? defaults.level, 1, 22, undefined),
          windowLog: clamp(searchParams.get('windowLog') ?? defaults.windowLog, 10, 27, undefined),
          resumeTimeout: clamp(defaults.resumeTimeout, 0, 24 * 3600e3, 5 * 60e3),
          ping: clamp(searchParams.get('ping'), 0, 3600e3, 0),
        }

        wss.handleUpgrade(req, socket, head, ws => {
          // the first message tells whether this is a new session or the resumption of a previous one
          ws.once('message', data => {
            let session
            try {
              // not compressed: the zstd streams start after it
              const [type, key, received] = JSON.parse(data)
              if (type !== C_HELLO) {
                return ws.terminate()
              }
              session = sessions.get(key)
              if (session !== undefined && session.target === target && session.canResume(received)) {
                debug('session resumed', { target, received })
                return session.attach(ws, opts, received)
              }
              session?.destroy()
            } catch (error) {
              warn('hello', { error })
              return ws.terminate()
            }

            debug('new session', opts)
            session = new RelaySession(opts)
            sessions.set(session.key, session)
            session.onExpire = () => {
              debug('session destroyed', { target })
              sessions.delete(session.key)
            }
            session.attach(ws, opts)
          })
        })
      } catch (error) {
        warn('upgrade', { error })
        socket.destroy()
      }
    })
  }
}
