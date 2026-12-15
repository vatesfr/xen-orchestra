// Transport talking to the XAPI relay of an xo-proxy instead of tunnelling
// JSON-RPC through its HTTP proxy.
//
// Designed for slow links between XO and the proxy:
// - single persistent connection, compressed with a persistent zstd context
// - `event.from` is run by the proxy next to the host, only the fields that
//   really changed are sent, this transport rebuilds complete snapshots
// - nothing is exchanged when nothing changes
//
// See ./_relay.mjs for the wire format.

import WebSocket from 'ws'

import XapiError from '../_XapiError.mjs'

import UnsupportedTransport from './_UnsupportedTransport.mjs'
import {
  ACK_BYTES,
  C_ACK,
  C_CALL,
  CLIENT_WINDOW_LOG,
  C_HELLO,
  C_RRD,
  C_SUBSCRIBE,
  Channel,
  E_UNSUPPORTED,
  E_XAPI,
  getAllRecordsClass,
  legendHash,
  patch,
  RELAY_PATH,
  S_ERROR,
  S_EVENTS,
  S_HELLO,
  S_RESULT,
  S_SUB_ERROR,
} from './_relay.mjs'

const TOKEN_PREFIX = 'xo-proxy-relay:'

// calls handled by the proxy itself instead of being forwarded to XAPI
const RELAY_METHOD_PREFIX = 'xo-proxy.'
const IDLE_TIMEOUT = 30e3
const HANDSHAKE_TIMEOUT = 20e3
const RE_HANDSHAKE_TIMEOUT = /handshake has timed out/
const RRD_CACHE_TTL = 3600e3
const ACK_DELAY = 30e3
const DEFAULT_PING_INTERVAL = 60e3
const RECONNECT_DELAYS = [1e3, 2e3, 5e3, 10e3, 30e3]

function toError(error) {
  if (error.k === E_XAPI) {
    return XapiError.wrap(error.e)
  }
  if (error.k === E_UNSUPPORTED) {
    return new UnsupportedTransport()
  }
  const e = new Error(error.m)
  e.code = error.c
  return e
}

class RelayClient {
  // exposed for tests and measurements
  channel = undefined
  stats = { connections: 0, resumptions: 0, eventsReceived: 0, eventsRebuilt: 0, sentWire: 0, receivedWire: 0 }

  // session on the proxy, survives connection failures
  #sessionKey
  #received = 0
  #acked = 0
  #ackTimer
  #ackedWire = 0
  #resumeTimeout = 0
  #resumeDeadline
  #reconnectTimer
  #reconnectAttempts = 0
  #onHello
  #onHelloFailure
  #closed = new WeakSet()

  #opts
  #connecting
  #ws
  #nextId = 0
  #calls = new Map() // id → { resolve, reject, class }
  #idleTimer

  // ref → { c: class, s: snapshot } — what the proxy knows that we know
  #shadow = new Map()

  // current subscription
  #subId
  #subSessionId
  #token
  #queue = []
  #counts = {} // valid_ref_counts
  #subError
  #waiter

  constructor(opts) {
    this.#opts = opts
  }

  #connect() {
    return (this.#connecting ??= new Promise((resolve, reject) => {
      const { httpProxy, url, allowUnauthorized, relay = {} } = this.#opts
      const proxyUrl = new URL(httpProxy)
      const wsUrl = new URL(RELAY_PATH, proxyUrl)
      wsUrl.protocol = proxyUrl.protocol === 'http:' ? 'ws:' : 'wss:'
      wsUrl.username = wsUrl.password = ''
      const { searchParams } = wsUrl
      searchParams.set('target', url.port ? `${url.hostname}:${url.port}` : url.hostname)
      if (url.protocol === 'http:') {
        searchParams.set('plain', '1')
      }
      if (allowUnauthorized) {
        searchParams.set('insecure', '1')
      }
      const pingInterval = Number(relay.pingInterval ?? DEFAULT_PING_INTERVAL)
      searchParams.set('ping', pingInterval)
      for (const key of ['level', 'windowLog']) {
        if (relay[key] !== undefined) {
          searchParams.set(key, relay[key])
        }
      }

      const ws = new WebSocket(wsUrl, {
        headers: {
          authorization:
            'Basic ' +
            Buffer.from(`${decodeURIComponent(proxyUrl.username)}:${decodeURIComponent(proxyUrl.password)}`).toString(
              'base64'
            ),
        },
        handshakeTimeout: HANDSHAKE_TIMEOUT,
        perMessageDeflate: false,
        rejectUnauthorized: !allowUnauthorized,
      })
      ws.once('unexpected-response', (req, res) => {
        req.destroy()
        const { statusCode } = res
        // an older proxy does not know this endpoint
        reject(
          statusCode === 404 || statusCode === 426
            ? new UnsupportedTransport()
            : new Error('xo-proxy relay: unexpected status code ' + statusCode)
        )
        this.#connecting = undefined
      })
      ws.once('error', error => {
        if (this.stats.connections === 0 && RE_HANDSHAKE_TIMEOUT.test(error.message)) {
          // an older proxy does not answer at all to an upgrade it does not know
          error = new UnsupportedTransport()
        }
        reject(error)
        this.#onClose(ws, error)
      })
      ws.once('close', () => this.#onClose(ws, new Error('xo-proxy relay: connection closed')))
      ws.once('open', () => {
        ++this.stats.connections
        this.#ws = ws

        // not compressed: the zstd streams start after it
        ws.send(JSON.stringify([C_HELLO, this.#sessionKey ?? null, this.#received]))

        this.#ackedWire = 0
        this.channel = new Channel(ws, {
          level: relay.level,
          windowLog: CLIENT_WINDOW_LOG,
          onMessage: message => this.#onMessage(message),
          onError: error => ws.terminate(error),
        })

        // calls can only be sent once we know whether the session has been resumed
        this.#onHello = resolve
        this.#onHelloFailure = reject

        // Detects dead links: without it, a silent failure would only be
        // noticed at the next call. Nothing is sent while data is flowing.
        let alive = true
        const markAlive = () => {
          alive = true
        }
        ws.on('message', markAlive)
        ws.on('pong', markAlive)
        const pingTimer = setInterval(() => {
          if (!alive) {
            return ws.terminate()
          }
          alive = false
          ws.ping()
        }, pingInterval)
        pingTimer.unref?.()
        ws.once('close', () => clearInterval(pingTimer))
      })
    }))
  }

  #hello([, key, resumed, resumeTimeout]) {
    this.#resumeTimeout = resumeTimeout
    this.#reconnectAttempts = 0
    this.#resumeDeadline = undefined
    if (resumed) {
      ++this.stats.resumptions
    } else {
      if (this.#sessionKey !== undefined) {
        // the proxy has forgotten us
        this.#reset(new XapiError('EVENTS_LOST', []))
      }
      this.#received = this.#acked = 0
    }
    this.#sessionKey = key
    this.#onHello()
    this.#onHello = this.#onHelloFailure = undefined
  }

  // forgets everything known from the proxy, the consumer needs a complete refetch
  #reset(error) {
    this.#sessionKey = undefined
    this.#shadow.clear()
    this.#queue.length = 0
    if (this.#subId !== undefined) {
      this.#subId = undefined
      this.#subError = error
      this.#wake()
    }
  }

  #onClose(ws, error) {
    // both `error` and `close` can be emitted for the same connection
    if (this.#closed.has(ws) || (this.#ws !== undefined && this.#ws !== ws)) {
      return
    }
    this.#closed.add(ws)

    // closed before the proxy said hello
    this.#onHelloFailure?.(error)
    this.#onHello = this.#onHelloFailure = undefined
    this.#ws = undefined
    this.#connecting = undefined
    const { channel } = this
    if (channel !== undefined) {
      this.stats.sentWire += channel.sentWire
      this.stats.receivedWire += channel.receivedWire
      channel.close()
      this.channel = undefined
    }
    clearTimeout(this.#idleTimer)
    clearTimeout(this.#ackTimer)
    this.#ackTimer = undefined

    error.code ??= 'ECONNRESET'
    for (const { reject } of this.#calls.values()) {
      reject(error)
    }
    this.#calls.clear()

    if (this.#subId === undefined || this.#sessionKey === undefined || this.#resumeTimeout === 0) {
      return this.#reset(error)
    }

    // The proxy keeps following the pool for us: keep our state and try to
    // come back, the pending `event.from` is not disturbed.
    const now = Date.now()
    this.#resumeDeadline ??= now + this.#resumeTimeout
    if (now >= this.#resumeDeadline) {
      this.#resumeDeadline = undefined
      return this.#reset(error)
    }
    const delays = RECONNECT_DELAYS
    const delay = delays[Math.min(this.#reconnectAttempts++, delays.length - 1)]
    clearTimeout(this.#reconnectTimer)
    this.#reconnectTimer = setTimeout(() => this.#connect().catch(Function.prototype), delay)
    this.#reconnectTimer.unref?.()
  }

  #ack() {
    clearTimeout(this.#ackTimer)
    this.#ackTimer = undefined
    const { channel } = this
    if (channel !== undefined && this.#acked !== this.#received) {
      this.#acked = this.#received
      this.#ackedWire = channel.receivedWire
      channel.send([C_ACK, this.#received, channel.receivedWire])
    }
  }

  #scheduleAck() {
    this.#ackTimer ??= setTimeout(() => {
      this.#ackTimer = undefined
      this.#ack()
    }, ACK_DELAY)
    this.#ackTimer.unref?.()
  }

  #wake() {
    const waiter = this.#waiter
    if (waiter !== undefined) {
      this.#waiter = undefined
      waiter()
    }
  }

  #checkIdle() {
    clearTimeout(this.#idleTimer)
    if (this.#calls.size === 0 && this.#subId === undefined && this.#ws !== undefined) {
      const ws = this.#ws
      this.#idleTimer = setTimeout(() => ws.close(), IDLE_TIMEOUT)
      this.#idleTimer.unref?.()
    }
  }

  #onMessage(message) {
    const type = message[0]
    if (type === S_HELLO) {
      return this.#hello(message)
    }
    ++this.#received

    // flow control: the proxy holds events back when too much is unacknowledged
    if (this.channel.receivedWire - this.#ackedWire >= ACK_BYTES) {
      this.#ack()
    }

    if (type === S_RESULT || type === S_ERROR) {
      const id = message[1]
      const call = this.#calls.get(id)
      if (call === undefined) {
        return
      }
      this.#calls.delete(id)
      this.#checkIdle()
      if (type === S_ERROR) {
        return call.reject(toError(message[2]))
      }
      const result = message[2]
      if (call.rrd !== undefined) {
        return call.resolve(this.#mergeRrd(call.rrd, result))
      }
      const cls = call.class
      if (cls !== undefined && result !== null && typeof result === 'object') {
        // same rule as the proxy: records returned by get_all_records become
        // the base of future deltas
        const shadow = this.#shadow
        for (const ref of Object.keys(result)) {
          shadow.set(ref, { c: cls, s: result[ref] })
        }
      }
      return call.resolve(result)
    }

    if (message[1] !== this.#subId) {
      // previous subscription
      if (type === S_EVENTS) {
        // must still be applied to stay in sync with the proxy
        this.#applyChanges(message[2])
      }
      return
    }

    if (type === S_EVENTS) {
      // lets the proxy forget how to rewind these changes
      this.#scheduleAck()

      if (message[3] !== undefined) {
        this.#counts = patch(this.#counts, message[3])
      }
      const events = this.#applyChanges(message[2])
      const queue = this.#queue
      for (const event of events) {
        queue.push(event)
      }
    } else if (type === S_SUB_ERROR) {
      this.#subId = undefined
      this.#subError = toError(message[2])
      this.#checkIdle()
    }
    this.#wake()
  }

  #applyChanges(changes) {
    const shadow = this.#shadow
    const events = []
    this.stats.eventsReceived += changes.length
    for (const change of changes) {
      const ref = change[0]
      const { length } = change
      if (length === 1) {
        const entry = shadow.get(ref)
        shadow.delete(ref)
        events.push({ class: entry.c, operation: 'del', ref })
      } else if (length === 3) {
        const entry = { c: change[1], s: change[2] }
        shadow.set(ref, entry)
        events.push({ class: entry.c, operation: 'add', ref, snapshot: entry.s })
      } else {
        const prev = shadow.get(ref)
        const p = change[1]
        const entry = { c: prev.c, s: p === 0 ? prev.s : patch(prev.s, p) }
        shadow.set(ref, entry)
        events.push({ class: entry.c, operation: 'mod', ref, snapshot: entry.s })
      }
    }
    this.stats.eventsRebuilt += events.length
    return events
  }

  // rows of rrd_updates already received, by host/step/metrics
  #rrd = new Map()

  // rebuilds a complete rrd_updates response from the rows we have and the new ones
  #mergeRrd({ key, start }, json) {
    let cached = this.#rrd.get(key)
    if (!json.incremental || cached === undefined) {
      const { legend } = json.meta
      cached = { hash: legendHash(legend), legend, rows: json.data }
      this.#rrd.set(key, cached)
    } else {
      // rows are sorted from the newest to the oldest, the first new row may
      // be one we already have
      const fresh = json.data
      const oldest = fresh.length === 0 ? Infinity : fresh[fresh.length - 1].t
      cached.rows = fresh.concat(cached.rows.filter(row => row.t < oldest && row.t >= start))
    }

    // forget the hosts and settings which are no longer asked for
    const now = Date.now()
    cached.usedAt = now
    for (const [key, { usedAt }] of this.#rrd) {
      if (now - usedAt > RRD_CACHE_TTL) {
        this.#rrd.delete(key)
      }
    }

    // new objects: the caller is free to alter them
    const { legend, rows } = cached
    return {
      meta: { ...json.meta, columns: legend.length, legend, rows: rows.length, start },
      data: rows.map(({ t, values }) => ({ t, values })),
    }
  }

  // a third argument (per-request undici options) may be passed by the
  // caller, it has no meaning here: timeouts are handled by the keep-alive
  async call(method, args) {
    if (this.#opts.httpProxy === undefined) {
      throw new UnsupportedTransport()
    }

    try {
      await this.#connect()
    } catch (error) {
      if (method === 'session.logout' && args[0] === this.#subSessionId) {
        // the consumer is leaving and the relay cannot be told: nothing to
        // follow any more, and nobody must keep waiting for events
        this.#subSessionId = undefined
        this.#reset(error)
      }
      throw error
    }

    if (method === 'event.from') {
      return this.#eventFrom(args)
    }

    return new Promise((resolve, reject) => {
      const id = this.#nextId++
      clearTimeout(this.#idleTimer)
      if (method.startsWith(RELAY_METHOD_PREFIX)) {
        if (method !== RELAY_METHOD_PREFIX + 'rrd_updates') {
          return reject(new Error('unknown relay method: ' + method))
        }
        // args: session id (added by xen-api), params
        const params = args[1]
        const key = JSON.stringify([params.address, params.step, params.metrics])
        const cached = this.#rrd.get(key)
        this.#calls.set(id, { resolve, reject, rrd: { key, start: params.start } })

        // only ask for the rows we do not have yet
        return this.channel.send([
          C_RRD,
          id,
          args[0],
          // `incremental: false`: for measurements
          params.incremental !== false &&
          cached !== undefined &&
          cached.rows.length !== 0 &&
          cached.rows[0].t >= params.start
            ? { ...params, legend: cached.hash, since: cached.rows[0].t }
            : params,
        ])
      }
      this.#calls.set(id, { resolve, reject, class: getAllRecordsClass(method) })
      this.channel.send([C_CALL, id, method, args])

      if (method === 'session.logout' && args[0] === this.#subSessionId) {
        // The consumer is leaving: nothing to follow any more, the proxy
        // stops its event loop as well and the connection is closed once the
        // host has answered.
        this.#subId = this.#subSessionId = undefined
        this.#sessionKey = undefined
        this.#queue.length = 0
        this.#wake()
        const { channel } = this
        const close = () => {
          if (this.channel === channel && this.#calls.size === 0 && this.#subId === undefined) {
            this.#ws?.close()
          }
        }
        this.#calls.get(id).resolve = result => {
          resolve(result)
          close()
        }
        this.#calls.get(id).reject = error => {
          reject(error)
          close()
        }
      }
    })
  }

  async #eventFrom(args) {
    const token = args[2]
    if (this.#subId === undefined || token !== this.#token) {
      if (typeof token === 'string' && token.startsWith(TOKEN_PREFIX)) {
        // our subscription is gone (error or connection lost): its token
        // means nothing for XAPI, a complete refetch is necessary
        const error = this.#subError
        this.#subError = undefined
        throw error instanceof XapiError ? error : new XapiError('EVENTS_LOST', [])
      }

      const id = (this.#subId = this.#nextId++)
      this.#subSessionId = args[0]
      this.#token = TOKEN_PREFIX + id
      this.#queue.length = 0
      this.#counts = {}
      this.#subError = undefined
      this.#wake()
      clearTimeout(this.#idleTimer)
      // the proxy runs the event loop on our behalf, with the same pace
      this.channel.send([C_SUBSCRIBE, id, args, this.#opts.debounce])
    }

    const queue = this.#queue
    if (queue.length === 0 && this.#subError === undefined) {
      // nothing is sent on the wire while waiting
      const timeout = args[3] * 1e3
      await new Promise(resolve => {
        const timer = setTimeout(resolve, timeout)
        this.#waiter = () => {
          clearTimeout(timer)
          resolve()
        }
      })
      this.#waiter = undefined
    }

    if (queue.length === 0 && this.#subError !== undefined) {
      const error = this.#subError
      this.#subError = undefined
      throw error
    }

    return { events: queue.splice(0), token: this.#token, valid_ref_counts: this.#counts }
  }
}

export default opts => {
  const client = new RelayClient(opts)
  const call = (method, args) => client.call(method, args)
  call.relay = client
  return call
}
