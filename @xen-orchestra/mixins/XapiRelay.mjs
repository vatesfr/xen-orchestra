// XAPI relay: bandwidth-frugal alternative to the HTTP proxy (CONNECT tunnel)
// for an XO which reaches, over a slow link, a pool that this xo-server is
// connected to.
//
// The cache of records of this xo-server is the single source: the relay does
// not fetch nor watch the pool itself, a session only keeps references to the
// records of the cache. Other calls are forwarded to the pool as is, with the
// session of the client.
//
// Counterpart of the `xo-proxy` transport of xen-api, see
// xen-api/transports/_relay.mjs for the wire format.

import { Agent, request } from 'undici'
import { randomBytes } from 'node:crypto'
import { createLogger } from '@xen-orchestra/log'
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
} from 'xen-api/transports/_relay.mjs'

import { parseBasicAuth } from './_parseBasicAuth.mjs'

const { debug, warn } = createLogger('xo:mixins:XapiRelay')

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

// The cache of records of a local Xapi, for all the sessions on this pool.
class SharedCache {
  #flushScheduled = false
  #onDispose
  #refs = new Map() // $id → ref
  #sessions = new Set()
  #tasks = new Set()
  #xapi

  #onChange = objects => {
    const refs = this.#refs
    const xapi = this.#xapi
    for (const id of Object.keys(objects)) {
      const object = objects[id]
      let ref
      if (object !== undefined) {
        ref = object.$ref
        refs.set(id, ref)
      } else {
        ref = refs.get(id)
        refs.delete(id)
        if (ref === undefined) {
          continue
        }
      }

      // always the current state of the cache: an event of the collection
      // may be outdated (e.g. removal of the previous UUID of an object)
      const record = xapi.getObjectByRef(ref, undefined)
      if (record?.$type === 'task') {
        this.#tasks.add(ref)
      } else {
        this.#tasks.delete(ref)
      }
      for (const session of this.#sessions) {
        session.recordChanged(ref, record)
      }
    }

    // additions, updates and removals of a same batch are sent together
    if (!this.#flushScheduled) {
      this.#flushScheduled = true
      setImmediate(() => {
        this.#flushScheduled = false
        for (const session of this.#sessions) {
          session.cacheChanged()
        }
      })
    }
  }

  #onDisconnected = () => {
    for (const session of this.#sessions) {
      session.destroy()
    }
    this.#dispose()
  }

  constructor(xapi, onDispose) {
    this.#xapi = xapi
    this.#onDispose = onDispose

    const { all } = xapi.objects
    for (const id of Object.keys(all)) {
      const object = all[id]
      this.#refs.set(id, object.$ref)
      if (object.$type === 'task') {
        this.#tasks.add(object.$ref)
      }
    }
    xapi.objects.on('add', this.#onChange).on('update', this.#onChange).on('remove', this.#onChange)
    xapi.on('disconnected', this.#onDisconnected)
  }

  get nTasks() {
    return this.#tasks.size
  }

  add(session) {
    this.#sessions.add(session)
  }

  remove(session) {
    if (this.#sessions.delete(session) && this.#sessions.size === 0) {
      this.#dispose()
    }
  }

  // ref → record for a class (lower case), undefined if the cache has none
  getAllRecords(cls) {
    const { all } = this.#xapi.objects
    let records
    for (const id of Object.keys(all)) {
      const object = all[id]
      if (object.$type.toLowerCase() === cls) {
        ;(records ??= {})[object.$ref] = object
      }
    }
    return records
  }

  #dispose() {
    const xapi = this.#xapi
    xapi.objects
      .removeListener('add', this.#onChange)
      .removeListener('update', this.#onChange)
      .removeListener('remove', this.#onChange)
    xapi.removeListener('disconnected', this.#onDisconnected)
    this.#onDispose()
  }
}

// A session survives its WebSocket for `resumeTimeout`: changes accumulate, so that a client coming back after a link
// failure only receives the net difference instead of refetching everything.
class RelaySession {
  key = randomBytes(12).toString('base64url')
  onExpire = undefined

  #cache
  #channel
  #dispatcher
  #expireTimer
  #resumeTimeout
  #subId
  #subSessionId
  #subscribed = false
  #subTypes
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

  // `valid_ref_counts` (only what xen-api uses of it), and what the client knows of it
  #counts = {}
  #sentCounts = {}

  constructor({ target, plain, insecure, resumeTimeout }, cache) {
    this.target = target
    this.#cache = cache
    cache.add(this)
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
        if (this.#resumeTimeout > 0 && this.#subscribed) {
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
    this.#subscribed = false
    this.#ws?.terminate()
    this.#cache.remove(this)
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

  async #xapiCall(method, params) {
    const res = await request(this.#url, {
      body: JSON.stringify({ jsonrpc: '2.0', id: 0, method, params }),
      dispatcher: this.#dispatcher,
      headers: { accept: 'application/json', 'content-type': 'application/json' },
      method: 'POST',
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
      this.#subscribe(message[1], message[2])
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
      this.#subscribed = false
      this.#subId = this.#subSessionId = undefined
    }

    const cls = getAllRecordsClass(method)

    // classes which are not in the cache (e.g. ignored by this xo-server) are
    // fetched from the pool, they will not receive any events
    let result = cls !== undefined ? this.#cache.getAllRecords(cls) : undefined
    if (result === undefined) {
      try {
        result = await this.#xapiCall(method, params)
      } catch (error) {
        return this.#send([S_ERROR, id, this.#serializeError(error)])
      }
    }

    if (this.#channel === undefined) {
      // the client is gone, it has already failed this call
      return
    }

    let undo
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
      const pending = this.#pending
      for (const ref of Object.keys(result)) {
        // only when there is no subscription yet (see #flush): this result
        // supersedes what was waiting for it
        pending.delete(ref)

        undo.set(ref, shadow.get(ref))
        shadow.set(ref, { c: cls, s: result[ref], e: false })
      }
    }
    this.#send([S_RESULT, id, result], undo)
  }

  #subscribe(id, [sessionId, types]) {
    // changes of the previous subscription must reach the client before the
    // ones of the new one
    this.#flush(true)
    this.#subscribed = true
    this.#subId = id
    this.#subSessionId = sessionId
    this.#subTypes = types.includes('*') ? undefined : new Set(types.map(type => type.toLowerCase()))
    this.#counts = this.#sentCounts = {}

    // A new subscription means that the consumer starts again from what it
    // has just fetched: nothing can be considered as already delivered by an
    // event, otherwise an unchanged object would be missing from its first
    // response (which matters if it treats that response as exhaustive).
    for (const entry of this.#shadow.values()) {
      entry.e = false
    }

    // what changed since the client fetched the records
    this.#flush()
  }

  // sends the net difference between what the client knows and the current state
  #flush(force = false) {
    const pending = this.#pending
    const channel = this.#channel
    if (channel === undefined || this.#subId === undefined) {
      // without client or subscription, changes keep accumulating
      return
    }
    if (!force && channel.sentWire - this.#ackedWire > MAX_IN_FLIGHT) {
      // The link is slower than the pool changes: instead of queueing events,
      // let them accumulate in `#pending` where they collapse into a net
      // difference, bounded by the size of the pool. #ack will flush them.
      return
    }
    const cache = this.#cache
    if (this.#counts.task !== cache.nTasks) {
      this.#counts = { task: cache.nTasks }
    }
    const counts = this.#sentCounts === this.#counts ? undefined : diff(this.#sentCounts, this.#counts)
    this.#sentCounts = this.#counts
    if (pending.size === 0 && counts === undefined) {
      return
    }

    const shadow = this.#shadow
    const types = this.#subTypes
    const changes = []
    for (const [ref, base] of pending) {
      const current = shadow.get(ref)
      if (types !== undefined && !types.has((current ?? base).c)) {
        // the cache may follow classes this client did not ask for
        pending.delete(ref)
      } else if (current === undefined) {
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

  // --- changes of the cache

  recordChanged(ref, record) {
    const shadow = this.#shadow
    const known = shadow.get(ref)
    if (known?.s === record) {
      return
    }

    const pending = this.#pending
    if (!pending.has(ref)) {
      pending.set(ref, known)
    }
    if (record === undefined) {
      shadow.delete(ref)
    } else {
      shadow.set(ref, { c: record.$type.toLowerCase(), s: record, e: true })
    }
  }

  cacheChanged() {
    this.#flush()
  }
}

// The Xapi of this xo-server which follows the target pool, if its cache is usable.
async function findLocalXapi(app, target) {
  const xapis = app.getAllXapis()

  let url
  try {
    url = new URL('https://' + target)
  } catch (error) {
    return
  }
  for (const xapi of Object.values(xapis)) {
    const xapiUrl = xapi._url
    if (
      xapi.status === 'connected' &&
      xapiUrl?.hostname === url.hostname &&
      String(xapiUrl.port ?? '') === url.port &&
      // records are there, an initial fetch in progress is not waited for
      (await Promise.race([
        xapi.objectsFetched.then(() => true),
        new Promise(resolve => setTimeout(resolve, 100, false)),
      ]))
    ) {
      return xapi
    }
  }
}

// same rules as the HTTP proxy
async function isAuthenticated(app, credentials) {
  if (credentials === undefined) {
    return false
  }

  try {
    const { user } = await app.authenticateUser(credentials)
    return user.permission === 'admin'
  } catch (error) {
    return false
  }
}

export default class XapiRelay {
  constructor(app, { httpServer }) {
    if (httpServer === undefined) {
      return
    }

    const wss = new WebSocketServer({ noServer: true, perMessageDeflate: false })
    const sessions = new Map()
    const caches = new Map() // local Xapi → SharedCache

    httpServer.on('upgrade', async (req, socket, head) => {
      if (!req.url.startsWith(RELAY_PATH)) {
        return
      }

      try {
        if (!(await isAuthenticated(app, parseBasicAuth(req.headers.authorization)))) {
          return socket.end('HTTP/1.1 401 Unauthorized\r\nwww-authenticate: Basic realm="proxy"\r\n\r\n')
        }

        const { searchParams } = new URL(req.url, 'http://localhost')
        const target = searchParams.get('target')
        if (target === null) {
          return socket.end('HTTP/1.1 400 Bad Request\r\n\r\n')
        }

        // without it, the client falls back on the tunnel of the HTTP proxy
        const localXapi = await findLocalXapi(app, target)
        if (localXapi === undefined) {
          return socket.end('HTTP/1.1 404 Not Found\r\n\r\n')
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

            if (localXapi.status !== 'connected') {
              return ws.terminate()
            }
            let cache = caches.get(localXapi)
            if (cache === undefined) {
              cache = new SharedCache(localXapi, () => caches.delete(localXapi))
              caches.set(localXapi, cache)
            }

            debug('new session', { target })
            session = new RelaySession(opts, cache)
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
