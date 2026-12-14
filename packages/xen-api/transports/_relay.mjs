// Shared between the `xo-proxy` transport and the XAPI relay of xo-proxy.
//
// Wire format: a WebSocket carrying, in each direction, ONE zstd stream for
// the whole life of the connection (the compression context is never reset,
// so everything already sent acts as a dictionary for what follows).
//
// Inside the decompressed stream, messages are length-prefixed (uint32 LE)
// JSON arrays.

import { createHash } from 'node:crypto'
import zlib from 'node:zlib'

const Z = zlib.constants

export const RELAY_PATH = '/xapi-relay/v1'

// client → proxy
export const C_CALL = 0 // [C_CALL, id, method, params]
export const C_SUBSCRIBE = 1 // [C_SUBSCRIBE, id, eventFromParams, debounce]
export const C_HELLO = 2 // [C_HELLO, sessionKey | null, receivedCount] always the first message
// [C_ACK, receivedCount, receivedWire]
//
// - receivedCount: messages received since the beginning of the session, lets
//   the proxy forget how to rewind them
// - receivedWire: compressed bytes received on this connection. Flow control:
//   the proxy stops sending events while more than MAX_IN_FLIGHT bytes are
//   unacknowledged. The send buffers (of the kernel, mostly) cannot be used
//   for this: megabytes fit in them, i.e. minutes of a slow link.
export const C_ACK = 3

// the client acknowledges at least every ACK_BYTES received
export const ACK_BYTES = 32 * 1024
export const MAX_IN_FLIGHT = 4 * ACK_BYTES

// [C_RRD, id, sessionId, { address, step, start, metrics: { host: [regexpSources], vm: [...] } }]
//
// `rrd_updates` of one host (and its VMs), fetched by the proxy, with only the
// columns whose metric matches one of the patterns of its type. Answered by a
// S_RESULT with the same JSON structure as XAPI.
//
// Incremental: when the client already has rows, it adds `since` (timestamp of
// its most recent row) and `legend` (legendHash of its columns). If the columns
// are still the same, the proxy only fetches and returns the rows from `since`,
// without `meta.legend`, and with `incremental: true`. The proxy keeps no state.
export const C_RRD = 4

export const legendHash = legend => createHash('sha1').update(legend.join('\n')).digest('base64')

// proxy → client
export const S_RESULT = 0 // [S_RESULT, id, result]
export const S_ERROR = 1 // [S_ERROR, id, error]
export const S_EVENTS = 2 // [S_EVENTS, subscriptionId, changes]
export const S_SUB_ERROR = 3 // [S_SUB_ERROR, subscriptionId, error]
export const S_HELLO = 4 // [S_HELLO, sessionKey, resumed, resumeTimeout] always the first message, not counted

// error kinds
export const E_XAPI = 0 // { k, e: JSON-RPC error object }
export const E_TRANSPORT = 1 // { k, m: message, c: code }
export const E_UNSUPPORTED = 2 // { k } host does not speak JSON-RPC

export const DEFAULT_LEVEL = 9
export const DEFAULT_WINDOW_LOG = 24 // 16 MiB of history

// The client only sends requests, small and repetitive: a big window would
// only cost memory on both sides (the receiver allocates as much).
export const CLIENT_WINDOW_LOG = 18

// ---------------------------------------------------------------------------

const isObject = v => v !== null && typeof v === 'object' && !Array.isArray(v)

// Returns `undefined` if both records are identical, otherwise a patch
// `{ s?: { key: value | { $p: patch } }, d?: [removedKeys] }`
//
// Plain objects (XAPI maps and records) are diffed recursively, anything else
// is replaced as a whole.
export function diff(prev, next) {
  let s, d
  for (const k of Object.keys(next)) {
    const a = prev[k]
    const b = next[k]
    if (a === b) {
      continue
    }
    if (isObject(a) && isObject(b)) {
      const p = diff(a, b)
      if (p !== undefined) {
        ;(s ??= {})[k] = { $p: p }
      }
    } else if (a === undefined || typeof a !== 'object' || typeof b !== 'object' || !deepEqual(a, b)) {
      // a map value which is itself an object with a single `$p` key would be
      // ambiguous, wrap it
      ;(s ??= {})[k] = isObject(b) ? { $v: b } : b
    }
  }
  for (const k of Object.keys(prev)) {
    if (!(k in next)) {
      ;(d ??= []).push(k)
    }
  }
  if (s === undefined && d === undefined) {
    return
  }
  const p = {}
  if (s !== undefined) {
    p.s = s
  }
  if (d !== undefined) {
    p.d = d
  }
  return p
}

function deepEqual(a, b) {
  if (a === b) {
    return true
  }
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') {
    return false
  }
  const isArray = Array.isArray(a)
  if (isArray !== Array.isArray(b)) {
    return false
  }
  if (isArray) {
    const n = a.length
    if (n !== b.length) {
      return false
    }
    for (let i = 0; i < n; ++i) {
      if (!deepEqual(a[i], b[i])) {
        return false
      }
    }
    return true
  }
  const keys = Object.keys(a)
  if (keys.length !== Object.keys(b).length) {
    return false
  }
  for (const k of keys) {
    if (!(k in b) || !deepEqual(a[k], b[k])) {
      return false
    }
  }
  return true
}

// Never mutates `prev`: records handed to the consumer may be frozen and are
// shared with it.
export function patch(prev, p) {
  const next = { ...prev }
  const { s, d } = p
  if (s !== undefined) {
    for (const k of Object.keys(s)) {
      const v = s[k]
      next[k] = isObject(v) ? ('$p' in v ? patch(prev[k], v.$p) : v.$v) : v
    }
  }
  if (d !== undefined) {
    for (const k of d) {
      delete next[k]
    }
  }
  return next
}

const RE_GET_ALL_RECORDS = /^([^.]+)\.get_all_records$/
// returns the event class of the records returned by this method, if any
export function getAllRecordsClass(method) {
  const m = RE_GET_ALL_RECORDS.exec(method)
  return m === null ? undefined : m[1].toLowerCase()
}

// ---------------------------------------------------------------------------

// Message channel over a WebSocket (`ws` API) with one persistent zstd context
// per direction.
export class Channel {
  // stats, in bytes
  sentRaw = 0
  sentWire = 0
  receivedRaw = 0
  receivedWire = 0

  #compress
  #decompress
  #flushScheduled = false
  #buffered = []
  #bufferedLength = 0

  constructor(ws, { level, windowLog, onMessage, onError }) {
    level = Number(level ?? DEFAULT_LEVEL)
    windowLog = Number(windowLog ?? DEFAULT_WINDOW_LOG)

    const compress = (this.#compress = zlib.createZstdCompress({
      params: { [Z.ZSTD_c_compressionLevel]: level, [Z.ZSTD_c_windowLog]: windowLog },
    }))
    compress.on('data', chunk => {
      this.sentWire += chunk.length
      if (ws.readyState === 1) {
        ws.send(chunk, { binary: true })
      }
    })
    compress.on('error', onError)

    const decompress = (this.#decompress = zlib.createZstdDecompress({
      params: { [Z.ZSTD_d_windowLogMax]: 27 },
    }))
    decompress.on('data', chunk => {
      this.#buffered.push(chunk)
      this.#bufferedLength += chunk.length
      try {
        this.#parse(onMessage)
      } catch (error) {
        onError(error)
      }
    })
    decompress.on('error', onError)

    ws.on('message', data => {
      this.receivedWire += data.length
      decompress.write(data)
    })
  }

  #parse(onMessage) {
    while (this.#bufferedLength >= 4) {
      // the length prefix itself may be split between chunks
      if (this.#buffered[0].length < 4) {
        this.#buffered = [Buffer.concat(this.#buffered, this.#bufferedLength)]
      }
      const length = this.#buffered[0].readUInt32LE(0)
      if (this.#bufferedLength < 4 + length) {
        return
      }

      // Chunks are only merged once the whole message has been received:
      // merging at each chunk copies a message of several MB hundreds of times.
      let buf = this.#buffered.length === 1 ? this.#buffered[0] : Buffer.concat(this.#buffered, this.#bufferedLength)
      const message = JSON.parse(buf.toString('utf8', 4, 4 + length))
      this.receivedRaw += length
      buf = buf.subarray(4 + length)
      this.#buffered = buf.length === 0 ? [] : [buf]
      this.#bufferedLength = buf.length
      onMessage(message)
    }
  }

  send(message) {
    const payload = Buffer.from(JSON.stringify(message))
    const header = Buffer.allocUnsafe(4)
    header.writeUInt32LE(payload.length, 0)
    this.sentRaw += payload.length
    const compress = this.#compress
    compress.write(header)
    compress.write(payload)

    // messages sent in the same tick share a single zstd block and a single
    // WebSocket frame/TLS record
    if (!this.#flushScheduled) {
      this.#flushScheduled = true
      setImmediate(() => {
        this.#flushScheduled = false
        compress.flush(Z.ZSTD_e_flush)
      })
    }
  }

  close() {
    this.#compress.destroy()
    this.#decompress.destroy()
  }
}
