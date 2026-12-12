import assert from 'assert'
import dns from 'dns'
import http from 'node:http'
import https from 'node:https'
import ms from 'ms'
import map from 'lodash/map.js'
import noop from 'lodash/noop.js'
import Obfuscate from '@vates/obfuscate'
import { Agent, interceptors, ProxyAgent, request } from 'undici'
import { coalesceCalls } from '@vates/coalesce-calls'
import { Collection } from 'xo-collection'
import { compose } from '@vates/compose'
import { createLogger } from '@xen-orchestra/log'
import { EventEmitter } from 'events'
import { Index } from 'xo-collection/index.js'
import { jsonHash } from '@vates/json-hash'
import { defer, fromCallback, ignoreErrors, pDelay, pRetry, pTimeout } from 'promise-toolbox'
import { limitConcurrency } from 'limit-concurrency-decorator'
import { decorateClass } from '@vates/decorate-with'
import { pipeline } from 'node:stream'
import { ProxyAgent as HttpProxyAgent } from 'proxy-agent'

import getTaskResult from './_getTaskResult.mjs'
import isGetAllRecordsMethod from './_isGetAllRecordsMethod.mjs'
import isReadOnlyCall from './_isReadOnlyCall.mjs'
import makeCallSetting from './_makeCallSetting.mjs'
import parseUrl from './_parseUrl.mjs'
import Ref from './_Ref.mjs'
import transports from './transports/index.mjs'
import { ACCEPT_GZIP, decodeBody } from './_contentEncoding.mjs'
import XapiError from './_XapiError.mjs'
import { noSuchObject } from 'xo-common/api-errors.js'

const { debug } = createLogger('xen-api')

export const DISCONNECTED_ERROR_CODE = 'XEN_API_DISCONNECTED'

export const NO_SESSION_ERROR_CODE = 'XEN_API_NO_SESSION'
const TRANSIENT_CONNECTION_ERROR_CODES = new Set(['ECONNREFUSED', 'ECONNRESET', 'EPIPE', 'UND_ERR_SOCKET'])
const isTransientConnectionError = error =>
  TRANSIENT_CONNECTION_ERROR_CODES.has(error?.code) || TRANSIENT_CONNECTION_ERROR_CODES.has(error?.cause?.code)

// ===================================================================
// Minimal `node:http(s)` request helper used by `putResource`.
// `fetch`/`undici` cannot be used here because `putResource` relies on a hack
// (see below) where a huge `content-length` is announced and the connection is
// cut once the real data has been sent
// Mimics the subset of `http-request-plus` that `putResource` depends on:
// resolves with the Node response on a 2xx status, otherwise rejects with an
// error carrying the response as `error.response` (whose body is drained, so a
// non-2xx response never leaks its socket). A stream body is never
// replayed, so redirects are not followed for it (`putResource` probes for
// redirections with an empty body beforehand).
function nodeRequest(url, { body, headers, maxRedirects = 5, signal, timeout, ...opts }) {
  url = url instanceof URL ? url : new URL(url)
  debug('nodeRequest', url.href)
  const bodyIsStream = body != null && typeof body.pipe === 'function'

  headers = { ...headers }
  if (body !== undefined && headers['content-length'] === undefined) {
    const length = bodyIsStream ? (body.headers?.['content-length'] ?? body.length) : Buffer.byteLength(body)
    if (length !== undefined) {
      headers['content-length'] = length
    }
  }

  let redirectsLeft = bodyIsStream ? 0 : maxRedirects

  const send = currentUrl =>
    new Promise((resolve, reject) => {
      const req = (currentUrl.protocol === 'https:' ? https : http).request(currentUrl, { ...opts, headers, signal })

      // before the response is received, errors reject the promise; afterwards,
      // they are forwarded to the response so an abnormally closed connection
      // (the 1PiB hack in `putResource` cuts the socket once the data has been
      // sent) does not reject a settled promise, and `putResource`'s
      // post-processing can handle the `ERR_STREAM_PREMATURE_CLOSE` itself
      let sendError = reject
      const onError = error => sendError(error)
      req.on('error', onError)

      if (timeout !== undefined) {
        req.setTimeout(timeout, () => {
          const error = new Error('HTTP connection has timed out')
          error.url = currentUrl.href
          req.destroy(error)
        })
      }

      req.on('response', response => {
        const { statusCode } = response
        const { location } = response.headers
        const isRedirect = statusCode >= 300 && statusCode < 400

        if (redirectsLeft > 0 && isRedirect && location !== undefined) {
          --redirectsLeft
          response.destroy()
          resolve(send(new URL(location, currentUrl)))
          return
        }

        sendError = error => response.destroy(error)
        // a client `IncomingMessage` has no `.url`; expose the final URL so
        // callers (e.g. `putResource`) can attach it as error context
        response.url = currentUrl.href
        const isOk = statusCode >= 200 && statusCode < 300
        if (isOk) {
          resolve(response)
        } else {
          const error = new Error(`${statusCode} ${response.statusMessage}`)
          Object.defineProperty(error, 'response', { value: response })

          response.destroy()
          reject(error)
        }
      })

      if (bodyIsStream) {
        // let `pipeline` own the request errors while streaming
        req.off('error', onError)
        pipeline(body, req, error => {
          if (error != null) {
            sendError(error)
          }
        })
      } else {
        req.end(body)
      }
    })

  return send(url)
}

// in seconds!
const EVENT_TIMEOUT = 60

// in milliseconds, a bit more than the long poll
const EVENT_RESPONSE_TIMEOUT = EVENT_TIMEOUT * 1e3 * 1.1

// undici releases a connection one event loop turn after its response: without
// waiting for it, a call made right after another one would open a new
// connection (a TLS handshake, 2 round trips) instead of using the same
const connectionReleased = () => new Promise(setImmediate)

// classes fetched and shown first when synchronizing a pool, see `_fetchFirstRecords`
//
// with the small classes they refer to: Xen Orchestra cannot show a host
// without its certificates, or tell where a storage is without its PBDs
const FIRST_TYPES = ['pool', 'host', 'host_metrics', 'Certificate', 'SR', 'PBD', 'VM', 'VM_metrics', 'VM_guest_metrics']

// XAPI query matching VMs which are neither templates nor snapshots
const NOT_A_TEMPLATE = 'field "is_a_template" = "false"'
const A_TEMPLATE = 'field "is_a_template" = "true"'

// fetches the records of a class which are shown first
const getFirstRecords = (type, call) =>
  type === 'VM' ? call('VM.get_all_records_where', [NOT_A_TEMPLATE]) : call(`${type}.get_all_records`)

// classes not watched in low bandwidth mode (see `_lowBandwidth`)
const LOW_BANDWIDTH_UNWATCHED_TYPES = new Set(['message', 'role'])

// ===================================================================

const { defineProperties, defineProperty, freeze, keys: getKeys } = Object

// -------------------------------------------------------------------

export { Ref }

// -------------------------------------------------------------------

const RESERVED_FIELDS = {
  id: true,
  pool: true,
  ref: true,
  type: true,
  xapi: true,
}

function getPool() {
  return this.$xapi.pool
}

// Wrap a bare IPv6 address in brackets so it is usable as a URL hostname.
// Addresses coming from XAPI (`host.address`, `HOST_IS_SLAVE`) are bare, while
// `URL`/`_parseUrl` expect IPv6 to be bracketed.
function formatHostname(hostname) {
  return typeof hostname === 'string' && hostname.includes(':') && hostname[0] !== '[' ? `[${hostname}]` : hostname
}

// -------------------------------------------------------------------

const CONNECTED = 'connected'
const CONNECTING = 'connecting'
const DISCONNECTED = 'disconnected'

const BARRIER_PREFIX = 'xo:barrier:'
const BARRIER_MAX_AGE = 60 * 60 * 1e3

// -------------------------------------------------------------------

const identity = value => value

// save current stack trace and add it to any rejected error
//
// This is especially useful when the resolution is separate from the initial
// call, which is often the case with RPC libs.
//
// There is a perf impact and it should be avoided in production.
const addSyncStackTrace = async promise => {
  const stackContainer = new Error()
  try {
    return await promise
  } catch (error) {
    let { stack } = stackContainer

    // remove first line which does not contain stack information, simply `Error`
    stack = stack.slice(stack.indexOf('\n') + 1)

    error.stack = [error.stack, 'From:', stack].join('\n')
    throw error
  }
}

// -------------------------------------------------------------------

export class Xapi extends EventEmitter {
  constructor(opts) {
    super()

    const { transport = 'auto' } = opts
    const createTransport = transports[transport]
    if (createTransport === undefined) {
      throw new Error('invalid transport: ' + transport)
    }
    this._createTransport = createTransport

    this._addSyncStackTrace =
      (opts.syncStackTraces ?? process.env.NODE_ENV === 'development') ? addSyncStackTrace : identity
    this._callTimeout = makeCallSetting(opts.callTimeout, 60 * 60 * 1e3) // 1 hour but will be reduced in the future
    this._httpCompression = Boolean(opts.httpCompression)
    this._httpInactivityTimeout = opts.httpInactivityTimeout ?? 5 * 60 * 1e3 // 5 mins
    this._eventPollDelay = opts.eventPollDelay ?? 60 * 1e3 // 1 min
    this._ignorePrematureClose = opts.ignorePrematureClose ?? true
    this._pool = null
    this._readOnly = Boolean(opts.readOnly)
    this._RecordsByType = { __proto__: null }
    this._reverseHostIpAddresses = opts.reverseHostIpAddresses ?? false

    this._call = limitConcurrency(opts.callConcurrency ?? 20)(this._call)

    this._roCallRetryOptions = {
      delay: 1e3,
      tries: 10,
      ...opts.roCallRetryOptions,
      when: { code: 'ECONNRESET' },
    }

    this._auth = opts.auth
    const url = parseUrl(opts.url)
    if (this._auth === undefined) {
      const user = url.username
      if (user === undefined) {
        throw new TypeError('missing credentials')
      }

      this._auth = {
        user,
        password: url.password,
      }
      delete url.username
      delete url.password
    }

    const { httpProxy } = opts
    // raw URL of the HTTP proxy, `_httpAgent` and `_undiciDispatcher` only
    // cover the HTTP(S) requests, consumers of raw TCP connections (NBD) need
    // the URL itself
    this._httpProxy = httpProxy
    this._allowUnauthorized = opts.allowUnauthorized
    const dispatcherOpts = {
      // XAPI speaks HTTP/1.1 only; undici >= 8 offers h2 during ALPN by default,
      // which buys us nothing here and changes how the TLS handshake looks to
      // XAPI and to whatever sits in front of it (stunnel, reverse proxies).
      allowH2: false,

      bodyTimeout: this._httpInactivityTimeout,
      headersTimeout: this._httpInactivityTimeout,

      // XAPI keeps idle connections open (more than 5 minutes) but does not
      // advertise it, so undici would close them after its 4 s default: every
      // stats refresh (5 s) or dashboard refresh (30 s) would then pay a new
      // TLS handshake (~4.4 KiB and 3 round trips, ~2 s on a satellite link)
      keepAliveTimeout: opts.keepAliveTimeout ?? 30e3,
    }
    const tlsOpts = {
      minVersion: 'TLSv1',
      rejectUnauthorized: !opts.allowUnauthorized,
    }
    if (httpProxy !== undefined) {
      this._httpAgent = new HttpProxyAgent({
        getProxyForUrl: () => httpProxy,
        rejectUnauthorized: !opts.allowUnauthorized,
      })

      const uri = new URL(httpProxy)
      const token = 'Basic ' + Buffer.from(`${uri.username}:${uri.password}`).toString('base64')
      this._undiciDispatcher = new ProxyAgent({
        ...dispatcherOpts,

        // the `allowH2` option above does not apply to the connection with the
        // HTTP proxy: undici cannot tunnel through HTTP/2 and reconnects endlessly
        proxyTls: { ...tlsOpts, allowH2: false },
        requestTls: tlsOpts,
        token,
        uri,
      })
    } else {
      this._undiciDispatcher = new Agent({
        ...dispatcherOpts,

        connect: tlsOpts,
      })
    }

    // Redirects used to be handled by the dispatcher's `maxRedirections` option,
    // which undici >= 8 silently ignores: it must now be an explicit
    // interceptor. This matters when talking to a slave, which answers a 302 to
    // the pool master. Calls that handle redirections themselves (`getResource`)
    // keep opting out with a per-request `maxRedirections: 0`.
    //
    // Warning: since undici 7, this interceptor follows the fetch spec and
    // rewrites a redirected POST into a bodyless GET, which would strip the
    // payload of an RPC call. Harmless for now because XAPI only redirects
    // GETs (`/export`, `/export_raw_vdi`, `/vm_rrd`) and PUTs (`/import`,
    // `/import_raw_vdi`, `/messages`, `/rrd_put`), and answers a
    // `HOST_IS_SLAVE` error instead of a redirection on the RPC endpoints
    this._undiciDispatcher = this._undiciDispatcher.compose(interceptors.redirect({ maxRedirections: 3 }))
    this._setUrl(url)

    // Addresses of known pool members, used to fail over to a surviving host
    // when the master becomes unreachable (e.g. HA promoted a new master after
    // the old one died). Seeded with the configured target and any addresses
    // passed by the caller (xo-server can persist these across restarts), then
    // refreshed from `host.get_all_records` on every successful session open.
    this._candidateHostnames = new Set([this._url.hostname])
    if (Array.isArray(opts.candidateHostnames)) {
      this._registerCandidateHostnames(opts.candidateHostnames)
    }
    // A dead host must fail the probe quickly rather than hang for the full
    // call timeout (which defaults to an hour).
    this._probeTimeout = opts.probeTimeout ?? 20e3

    this._connected = new Promise(resolve => {
      this._resolveConnected = resolve
    })
    this._disconnected = Promise.resolve()
    this._sessionId = undefined
    this._status = DISCONNECTED

    this._lcToTypes = { __proto__: null } // set by _getTypes
    this._watchEventsError = undefined
    this._lastEventFetchedTimestamp = undefined

    const objects = new Collection()
    objects.createIndex('type', new Index('$type'))
    this._objects = objects

    this._debounce = opts.debounce ?? 200

    // Low bandwidth mode, for pools reached through slow or metered links (e.g.
    // satellite): trade freshness for volume.
    //
    // - `message` and `role` are not watched: messages are polled with
    //   `message.get_since` (only the last `lowBandwidthMessagesMaxAge`), roles
    //   are static and unused
    // - events are fetched every `lowBandwidthDebounce` ms, except shortly after
    //   an action, when they are fetched as usual
    this._lowBandwidth = Boolean(opts.lowBandwidth)
    this._lowBandwidthDebounce = opts.lowBandwidthDebounce ?? 10e3
    this._lowBandwidthActionWindow = opts.lowBandwidthActionWindow ?? 30e3
    this._lowBandwidthMessagesInterval = opts.lowBandwidthMessagesInterval ?? 5 * 60e3
    this._lowBandwidthMessagesMaxAge = opts.lowBandwidthMessagesMaxAge ?? 7 * 24 * 60 * 60e3
    this._lastActionTimestamp = 0
    this._messagesPollerSessionId = undefined
    this._wakeEventLoop = undefined
    this._objectsByRef = { __proto__: null }
    this._objectsFetched = new Promise(resolve => {
      this._resolveObjectsFetched = resolve
    })
    this._eventWatchers = { __proto__: null }
    this._taskWatchers = undefined // set in _watchEvents
    this._watchedTypes = undefined
    const { watchEvents } = opts
    if (watchEvents !== false) {
      if (Array.isArray(watchEvents)) {
        this._watchedTypes = watchEvents
      }

      this.watchEvents()
    }
  }

  get allowUnauthorized() {
    return this._allowUnauthorized
  }

  get httpCompression() {
    return this._httpCompression
  }

  get lowBandwidth() {
    return this._lowBandwidth
  }

  get httpProxy() {
    return this._httpProxy
  }

  get readOnly() {
    return this._readOnly
  }

  set readOnly(ro) {
    this._readOnly = Boolean(ro)
  }

  // ===========================================================================
  // Connection
  // ===========================================================================

  get connected() {
    return this._connected
  }

  get disconnected() {
    return this._disconnected
  }

  get pool() {
    return this._pool
  }

  // Addresses of the known pool members (current target + every host seen on
  // the pool). Callers can persist this and feed it back as
  // `opts.candidateHostnames` so master failover still works after a restart,
  // when the only otherwise-known address may be a dead master.
  get candidateHostnames() {
    return [...this._candidateHostnames]
  }

  get sessionId() {
    assert.strictEqual(this._status, CONNECTED)
    return this._sessionId
  }

  get status() {
    return this._status
  }

  connect = coalesceCalls(this.connect)
  // eslint-disable-next-line no-dupe-class-members
  async connect() {
    const status = this._status

    if (status === CONNECTED) {
      return
    }

    assert.strictEqual(status, DISCONNECTED)

    this._status = CONNECTING
    this._disconnected = new Promise(resolve => {
      this._resolveDisconnected = resolve
    })

    try {
      await this._sessionOpenWithFailover()

      debug(this._humanId + ': connected')
      this._status = CONNECTED
      this._resolveConnected()
      this._resolveConnected = undefined
      this.emit(CONNECTED)
    } catch (error) {
      ignoreErrors.call(this.disconnect())

      throw error
    }
  }

  async disconnect() {
    const status = this._status

    if (status === DISCONNECTED) {
      return
    }

    if (status === CONNECTED) {
      this._connected = new Promise(resolve => {
        this._resolveConnected = resolve
      })
    } else {
      assert.strictEqual(status, CONNECTING)
    }

    const sessionId = this._sessionId
    if (sessionId !== undefined) {
      this._sessionId = undefined
      ignoreErrors.call(this._call('session.logout', [sessionId]))
    }

    debug(this._humanId + ': disconnected')

    this._status = DISCONNECTED
    this._resolveDisconnected()
    this._resolveDisconnected = undefined
    this.emit(DISCONNECTED)
  }

  // ===========================================================================
  // RPC calls
  // ===========================================================================

  computeCacheKey(...args) {
    return jsonHash(args)
  }

  // this should be used for instantaneous calls; otherwise, use `callAsync`
  call(method, ...args) {
    if (isReadOnlyCall(method, args)) {
      return this._roCall(method, args)
    }
    if (this._readOnly) {
      return Promise.reject(new Error(`cannot call ${method}() in read only mode`))
    }
    this._onAction(method)
    const promise = this._sessionCall(method, args)
    if (this._lowBandwidth && (method === 'message.destroy' || method === 'message.destroy_many')) {
      // messages are not watched in low bandwidth mode
      promise.then(() => {
        const refs = method === 'message.destroy' ? [args[0]] : args[0]
        refs.forEach(ref => this._removeRecordFromCache('message', ref))
      }, noop)
    }
    return promise
  }

  async callAsync(signal, method, ...args) {
    if (this._readOnly && !isReadOnlyCall(method, args)) {
      throw new Error(`cannot call ${method}() in read only mode`)
    }

    this._onAction(method)

    signal?.throwIfAborted()

    const taskRef = await this._sessionCall(`Async.${method}`, args)

    const promise = this.watchTask(taskRef)

    this._cancelTaskOnAbort(signal, taskRef, promise)

    const destroyTask = () => ignoreErrors.call(this._sessionCall('task.destroy', [taskRef]))
    promise.then(destroyTask, destroyTask)

    try {
      return await promise
    } catch (error) {
      // once the signal is aborted, the call rejects with its reason, as when it is aborted before the call, instead
      // of the error of the cancelled task
      signal?.throwIfAborted()
      throw error
    }
  }

  // ===========================================================================
  // Objects handling helpers
  // ===========================================================================

  async getAllRecords(type) {
    return map(await this._roCall(`${type}.get_all_records`), (record, ref) => this._wrapRecord(type, ref, record))
  }

  async getRecord(type, ref) {
    return this._wrapRecord(type, ref, await this._roCall(`${type}.get_record`, [ref]))
  }

  async getRecordByUuid(type, uuid) {
    return this.getRecord(type, await this._roCall(`${type}.get_by_uuid`, [uuid]))
  }

  getRecords(type, refs) {
    return Promise.all(refs.map(ref => this.getRecord(type, ref)))
  }

  getField(type, ref, field) {
    return this._roCall(`${type}.get_${field}`, [ref])
  }

  async getFieldByUuid(type, uuid, field) {
    return this.getField(type, await this._roCall(`${type}.get_by_uuid`, [uuid]), field)
  }

  setField(type, ref, field, value) {
    return this.call(`${type}.set_${field}`, ref, value).then(noop)
  }

  setFields(type, ref, fields) {
    return Promise.all(
      // eslint-disable-next-line array-callback-return
      getKeys(fields).map(field => {
        const value = fields[field]
        if (value !== undefined) {
          return this.call(`${type}.set_${field}`, ref, value)
        }
      })
    ).then(noop)
  }

  setFieldEntries(type, ref, field, entries) {
    return Promise.all(
      // eslint-disable-next-line array-callback-return
      getKeys(entries).map(entry => {
        const value = entries[entry]
        if (value !== undefined) {
          return this.setFieldEntry(type, ref, field, entry, value)
        }
      })
    ).then(noop)
  }

  async setFieldEntry(type, ref, field, entry, value) {
    if (value === null) {
      return this.call(`${type}.remove_from_${field}`, ref, entry).then(noop)
    }

    // `cores-per-socket` is always present in `platform`, see https://github.com/vatesfr/xen-orchestra/pull/9136
    // so, updating `platform` is the only way to change the `cores-per-socket` value
    // this is a workaround, waiting for the XAPI to fix the `cores-per-socket: undefined` bug
    if (type === 'VM' && field === 'platform' && entry === 'cores-per-socket') {
      const platform = await this.getField('VM', ref, 'platform')
      platform['cores-per-socket'] = value
      return this.call('VM.set_platform', ref, platform)
    }

    while (true) {
      // First, remove any previous value to avoid triggering an unnecessary
      // `MAP_DUPLICATE_KEY` error which will appear in the XAPI logs
      //
      // This is safe because this method does not throw if the entry is missing.
      //
      // See https://xcp-ng.org/forum/post/68761
      await this.call(`${type}.remove_from_${field}`, ref, entry)

      try {
        await this.call(`${type}.add_to_${field}`, ref, entry, value)
        return
      } catch (error) {
        if (error?.code !== 'MAP_DUPLICATE_KEY') {
          throw error
        }
      }
    }
  }

  // ===========================================================================
  // HTTP requests
  // ===========================================================================

  // stops the task when `signal` is aborted (right away if it already is), until the task settles
  //
  // `task.cancel` only stops a task that XAPI drives (an `Async.*` task, the task of a transfer whose request has been
  // sent) and leaves a task that nothing drives pending forever: while `isDriven()` returns false, the task is marked as
  // cancelled instead
  _cancelTaskOnAbort(signal, taskRef, pTaskResult, isDriven = () => true) {
    if (signal === undefined) {
      return
    }
    const onAbort = () => {
      if (isDriven()) {
        ignoreErrors.call(this._sessionCall('task.cancel', [taskRef]))
      } else {
        this._setTaskCancelled(taskRef)
      }
    }
    signal.addEventListener('abort', onAbort, { once: true })
    const removeListener = () => signal.removeEventListener('abort', onAbort)
    pTaskResult.then(removeListener, removeListener)
    if (signal.aborted) {
      onAbort()
    }
  }

  // marks as cancelled a task that nothing drives, see `_cancelTaskOnAbort()`
  _setTaskCancelled(taskRef) {
    ignoreErrors.call(this._sessionCall('task.set_status', [taskRef, 'cancelled']))
  }

  // rejects if `signal` is already aborted, before any task or request is created
  //
  // a task passed by the caller will never be driven by a request: it is marked as cancelled
  async _throwIfAbortedBeforeTransfer(signal, task) {
    if (signal === undefined || !signal.aborted) {
      return
    }
    if (task !== undefined && typeof task !== 'boolean') {
      const taskRef = await Promise.resolve(task).catch(noop)
      if (taskRef !== undefined) {
        this._setTaskCancelled(taskRef)
      }
    }
    signal.throwIfAborted()
  }

  // `allowCompression`: the caller reads a small text body and accepts it compressed if `httpCompression` is enabled,
  // not the default because streams such as exports are forwarded with their headers
  async getResource(signal, pathname, { allowCompression = false, host, query, task } = {}) {
    await this._throwIfAbortedBeforeTransfer(signal, task)

    const taskRef = await this._autoTask(task, `Xapi#getResource ${pathname}`)

    query = { ...query, session_id: this.sessionId }

    // whether a request that drives the task has been sent, see `_cancelTaskOnAbort()`
    let requestSent = false

    let pTaskResult
    if (taskRef !== undefined) {
      query.task_id = taskRef
      pTaskResult = this.watchTask(taskRef)

      // the promise will be used later
      pTaskResult.catch(noop)

      this._cancelTaskOnAbort(signal, taskRef, pTaskResult, () => requestSent)
    }

    let url = new URL('http://localhost')
    url.protocol = this._url.protocol
    await this._setHostAddressInUrl(url, host)

    const compression = allowCompression && this._httpCompression
    const response = await this._addSyncStackTrace(
      pRetry(
        async () => {
          // aborted while the task was created, the host address resolved or before following a redirection: no
          // request has been sent, the task has been marked as cancelled
          signal?.throwIfAborted()
          requestSent = true

          return request(url, {
            dispatcher: this._undiciDispatcher,
            headers: compression ? ACCEPT_GZIP : undefined,
            maxRedirections: 0,
            method: 'GET',
            path: pathname,
            query,
            signal,
          }).then(response => {
            const { statusCode } = response
            if (((statusCode / 100) | 0) === 2) {
              return response
            }
            const error = new Error(`unexpected ${response.statusCode}`)
            Object.defineProperty(error, 'response', { value: response })
            throw error
          })
        },
        {
          when: error => error.response !== undefined && error.response.statusCode === 302,
          onRetry: async error => {
            // the host has redirected the request, it does not drive the task
            requestSent = false

            const response = error.response
            if (response === undefined || response.body === undefined) {
              throw error
            }
            response.body.on('error', noop)
            response.body.destroy()
            url = await this._replaceHostAddressInUrl(new URL(response.headers.location, url))
            query = Object.fromEntries(url.searchParams.entries())
            pathname = url.pathname
            url.pathname = url.search = ''
          },
        }
      )
    )

    if (compression) {
      decodeBody(response)
    }

    if (pTaskResult !== undefined) {
      response.task = pTaskResult
    }

    return response
  }

  async putResource(signal, body, pathname, { host, query, task } = {}) {
    if (this._readOnly) {
      throw new Error('cannot put resource in read only mode')
    }

    await this._throwIfAbortedBeforeTransfer(signal, task)

    const taskRef = await this._autoTask(task, `Xapi#putResource ${pathname}`)

    query = { ...query, session_id: this.sessionId }

    // whether the request that drives the task has been sent, see `_cancelTaskOnAbort()`
    let requestSent = false

    let pTaskResult
    if (taskRef !== undefined) {
      query.task_id = taskRef
      pTaskResult = this.watchTask(taskRef)

      // the promise will be used later
      pTaskResult.catch(noop)

      this._cancelTaskOnAbort(signal, taskRef, pTaskResult, () => requestSent)
    }

    const headers = {}

    // XAPI does not support chunk encoding so there is no proper way to send
    // data without knowing its length
    //
    // as a workaround, a huge content length (1PiB) is added (so that the
    // server won't prematurely cut the connection), and the connection will be
    // cut once all the data has been sent without waiting for a response
    const isStream = typeof body.pipe === 'function'
    const useHack = isStream && body.length === undefined
    if (useHack) {
      console.warn(this._humanId, 'Xapi#putResource', pathname, 'missing length')

      headers['content-length'] = '1125899906842624'
    }

    const url = new URL('http://localhost')
    url.protocol = this._url.protocol
    url.pathname = pathname
    url.search = new URLSearchParams(query)
    await this._setHostAddressInUrl(url, host)

    const doRequest = (url, opts) =>
      nodeRequest(url, {
        agent: this._httpAgent,
        body,
        headers,
        method: 'PUT',
        rejectUnauthorized: !this._allowUnauthorized,
        signal,

        // this is an inactivity timeout (unclear in Node doc)
        timeout: this._httpInactivityTimeout,

        // Support XS <= 6.5 with Node => 12
        minVersion: 'TLSv1',

        ...opts,
      })

    // sends the request that drives the task
    const doTaskRequest = url => {
      // aborted while the task was created, the host address resolved or the redirections probed: no request has been
      // sent, the task has been marked as cancelled
      signal?.throwIfAborted()
      requestSent = true

      return doRequest(url)
    }

    const dummyUrl = new URL(url)
    dummyUrl.searchParams.delete('task_id')

    // if body is a stream, sends a dummy request to probe for a redirection
    // before consuming body
    const response = await this._addSyncStackTrace(
      isStream
        ? doRequest(dummyUrl, {
            body: '',

            maxRedirects: 0,
          }).then(
            response => {
              response.destroy()
              return doTaskRequest(url)
            },
            async error => {
              let response
              if (error != null && (response = error.response) != null) {
                response.destroy()

                const {
                  headers: { location },
                  statusCode,
                } = response
                if (statusCode === 302 && location !== undefined) {
                  // ensure the original query is sent
                  const newUrl = new URL(location, url)
                  newUrl.searchParams.set('task_id', query.task_id)
                  return doTaskRequest(await this._replaceHostAddressInUrl(newUrl))
                }
              }

              throw error
            }
          )
        : doTaskRequest(url)
    )

    if (pTaskResult !== undefined) {
      if (useHack) {
        // In case of the hack, ignore (but log) the very probably `VDI_IO_ERROR` because it is usually irrelevant
        //
        // except for a VM import: a failed task means no VM has been created, and the caller needs the VM ref
        pTaskResult = pTaskResult.catch(error => {
          if (error.code === 'VDI_IO_ERROR' && pathname !== '/import/') {
            console.warn(this._humanId, 'Xapi#putResource> task result ', pathname, error)
          } else {
            error.url = response.url
            throw error
          }
        })
      } else {
        pTaskResult = pTaskResult.catch(error => {
          error.url = response.url
          throw error
        })

        // avoid unhandled rejection in case the upload fails
        pTaskResult.catch(noop)
      }
    }

    try {
      const { req } = response
      if (!req.finished) {
        await new Promise((resolve, reject) => {
          req.on('finish', resolve)
          response.on('error', reject)

          // `nodeRequest()` forwards the request errors to the response, which does not emit them once it has
          // ended: XAPI sends a complete 200 at the start of some uploads (e.g. `/import_raw_vdi/`), and an aborted
          // upload would never settle
          req.on('error', reject)
          req.on('close', () =>
            reject(Object.assign(new Error('Premature close'), { code: 'ERR_STREAM_PREMATURE_CLOSE' }))
          )
        })
      }

      if (useHack) {
        response.destroy()
      } else {
        // consume the response
        response.resume()
        await new Promise((resolve, reject) => {
          response.on('end', resolve).on('error', reject)
        })
      }
    } catch (error) {
      if (this._ignorePrematureClose && error.code === 'ERR_STREAM_PREMATURE_CLOSE') {
        console.warn(this._humanId, 'Xapi#putResource', pathname, error)
      } else {
        throw error
      }
    }

    return pTaskResult
  }

  // ===========================================================================
  // Events & cached objects
  // ===========================================================================

  get objects() {
    return this._objects
  }

  get objectsFetched() {
    return this._objectsFetched
  }

  get lastEventFetchedTimestamp() {
    return this._lastEventFetchedTimestamp
  }

  get watchEventsError() {
    return this._watchEventsError
  }

  // ensure we have received all events up to this call
  //
  // optionally returns the up to date object for the given ref
  async barrier(ref) {
    const eventWatchers = this._eventWatchers
    if (eventWatchers === undefined) {
      throw new Error('Xapi#barrier() requires events watching')
    }

    const key = BARRIER_PREFIX + Math.random().toString(36).slice(2)
    const { $ref: poolRef, other_config } = this._pool

    const { promise, resolve } = defer()
    eventWatchers[key] = resolve

    const now = Date.now()

    // delete stale entries
    for (const key of Object.keys(other_config)) {
      if (key.startsWith(BARRIER_PREFIX) && now - other_config[key] > BARRIER_MAX_AGE) {
        ignoreErrors.call(this._sessionCall('pool.remove_from_other_config', [poolRef, key]))
      }
    }

    await this._sessionCall('pool.add_to_other_config', [
      poolRef,
      key,

      // use ms timestamp as values to enable identification of stale entries
      String(now),
    ])

    await this._addSyncStackTrace(promise)

    ignoreErrors.call(this._sessionCall('pool.remove_from_other_config', [poolRef, key]))

    if (ref !== undefined) {
      return this.getObjectByRef(ref)
    }
  }

  // create a task and automatically destroy it when settled
  //
  //  allowed even in read-only mode because it does not have impact on the
  //  XenServer and it's necessary for getResource()
  async createTask(nameLabel, nameDescription = '') {
    const taskRef = await this._sessionCall('task.create', [nameLabel, nameDescription])

    const destroyTask = () => ignoreErrors.call(this._sessionCall('task.destroy', [taskRef]))
    this.watchTask(taskRef).then(destroyTask, destroyTask)

    return taskRef
  }

  // Nice getter which returns the object for a given $id (internal to
  // this lib), UUID (unique identifier that some objects have) or
  // opaque reference (internal to XAPI).
  getObject(idOrUuidOrRef, defaultValue) {
    if (typeof idOrUuidOrRef === 'object') {
      idOrUuidOrRef = idOrUuidOrRef.$id
    }

    const object = this._objects.all[idOrUuidOrRef] || this._objectsByRef[idOrUuidOrRef]

    if (object !== undefined) return object

    if (arguments.length > 1) return defaultValue

    throw noSuchObject(idOrUuidOrRef)
  }

  // Returns the object for a given opaque reference (internal to
  // XAPI).
  getObjectByRef(ref, defaultValue) {
    const object = this._objectsByRef[ref]

    if (object !== undefined) return object

    if (arguments.length > 1) return defaultValue

    throw noSuchObject(ref)
  }

  // Returns the object for a given UUID (unique identifier that some
  // objects have).
  getObjectByUuid(uuid, defaultValue) {
    // Objects ids are already UUIDs if they have one.
    const object = this._objects.all[uuid]

    if (object !== undefined) return object

    if (arguments.length > 1) return defaultValue

    throw noSuchObject(uuid)
  }

  // manually run events watching if set to `false` in constructor
  //
  // `_watchEvents` only returns on a failure it does not handle (e.g. an exception thrown by a listener of
  // the objects collection) and nothing restarts it: the cache would stay frozen on a connection which still
  // looks alive. Disconnect instead: reconnecting is up to the owner of this connection, which listens to
  // `disconnected` (xo-server does) and rebuilds what its listeners derived from the cache. Recovering in place
  // would keep whatever state the failing listener left half-updated. An owner which does not reconnect (the
  // backup worker, the proxy) sees its next call fail instead of waiting forever on a frozen cache.
  watchEvents() {
    ignoreErrors.call(
      this._watchEvents().catch(error => {
        console.warn(`${this._humanId}: the event loop failed, disconnecting`, error)
        this._watchEventsError = error
        return this.disconnect().catch(disconnectError => {
          console.warn(`${this._humanId}: failed to disconnect after the event loop failed`, disconnectError)
        })
      })
    )
  }

  async watchTask(ref) {
    const watchers = this._taskWatchers
    if (watchers === undefined) {
      throw new Error('Xapi#watchTask() requires events watching')
    }

    // allow task object to be passed
    if (ref.$ref !== undefined) ref = ref.$ref

    let watcher = watchers[ref]
    if (watcher === undefined) {
      // sync check if the task is already settled
      const task = this._objectsByRef[ref]
      if (task !== undefined) {
        const result = getTaskResult(task)
        if (result !== undefined) {
          return result
        }
      }

      watcher = watchers[ref] = defer()
    }

    debug(`${this._humanId}: watching task`, { ref })
    try {
      const result = await this._addSyncStackTrace(watcher.promise)

      debug(`${this._humanId}: task succeeded`, { ref, result })

      return result
    } catch (error) {
      debug(`${this._humanId}: task failed`, { ref, error })

      throw error
    }
  }

  // ===========================================================================
  // Private
  // ===========================================================================

  async _call(method, args = [], timeout = this._callTimeout(method, args), requestOpts) {
    // it pass server's credentials as param
    const obfuscated =
      method === 'session.login_with_password' ? '* obfuscated *' : Obfuscate.replace(args, '* obfuscated *')

    // do not log the session ID
    //
    // TODO: should log at the session level to avoid logging sensitive
    // values?
    if (Array.isArray(obfuscated)) {
      const sessionId = this._sessionId
      obfuscated.forEach((arg, i) => {
        if (arg === sessionId) {
          obfuscated[i] = '* session id *'
        }
      })
    }

    if (method === 'pool.join' || method === 'pool.join_force') {
      obfuscated[3] = '* obfuscated *'
    }

    const callId = Math.random().toString(36).slice(2)
    const startTime = Date.now()
    debug(`${this._humanId}: ${method} started`, { callId, args: obfuscated })
    try {
      const result = await pTimeout.call(this._addSyncStackTrace(this._transport(method, args, requestOpts)), timeout)

      const duration = Date.now() - startTime
      debug(`${this._humanId}: ${method} succeeded after ${ms(duration)}`, { callId, result })

      await connectionReleased()

      return result
    } catch (error) {
      const duration = Date.now() - startTime

      debug(`${this._humanId}: ${method} failed after ${ms(duration)}`, { callId, error })

      await connectionReleased()

      error.call = {
        duration,
        method,
        params: obfuscated,
      }

      throw error
    }
  }

  // return a promise which resolves to a task ref or undefined
  _autoTask(task = this._taskWatchers !== undefined, name) {
    if (task === false) {
      return Promise.resolve()
    }

    if (task === true) {
      return this.createTask(name)
    }

    // either a reference or a promise to a reference
    return Promise.resolve(task)
  }

  /**
   * Settles like `promise`, unless the connection is closed first, in which case
   * it rejects with an error whose `code` is `DISCONNECTED_ERROR_CODE`
   *
   * @param {Promise} promise
   * @returns {Promise}
   */
  _interruptOnDisconnect(promise) {
    let listener
    const pWrapper = new Promise((resolve, reject) => {
      promise.then(resolve, reject)
      this.on(
        DISCONNECTED,
        (listener = () => {
          const error = new Error('disconnected')
          error.code = DISCONNECTED_ERROR_CODE
          reject(error)
        })
      )
    })
    const clean = () => {
      this.removeListener(DISCONNECTED, listener)
    }
    pWrapper.then(clean, clean)
    return pWrapper
  }

  _sessionCallRetryOptions = {
    tries: 2,
    when: error =>
      this._status !== DISCONNECTED && error?.code === 'SESSION_INVALID' && this._auth.password !== undefined,
    onRetry: () => this._sessionOpen(),
  }
  async _sessionCall(method, args) {
    if (method.startsWith('session.')) {
      return Promise.reject(new Error('session.*() methods are disabled from this interface'))
    }

    try {
      return await pRetry(() => {
        const sessionId = this._sessionId
        if (sessionId === undefined) {
          const error = new Error('no session, the connection to XAPI is being re-established')
          error.code = NO_SESSION_ERROR_CODE
          throw error
        }

        const newArgs = [sessionId]
        if (args !== undefined) {
          newArgs.push.apply(newArgs, args)
        }

        return this._call(method, newArgs)
      }, this._sessionCallRetryOptions)
    } catch (error) {
      if (error?.code === 'SESSION_INVALID') {
        await ignoreErrors.call(this.disconnect())
      }

      throw error
    }
  }

  // The login is retried on `HOST_IS_SLAVE`, to follow the redirect to the
  // master, and on transient connection errors, as a toolstack restart refuses
  // or resets connections for a few seconds
  //
  // Both share the tries because they happen in a row: the new master refuses
  // the connection while its toolstack restarts. That also allows a second
  // redirect, which is still bounded.
  //
  // Timeouts are not retried: `_sessionOpenWithFailover` must reach the other
  // pool members quickly when this host is down
  //
  // FIXME: (probably rare) race condition leading to unnecessary login when:
  // 1. two calls using an invalid session start
  // 2. one fails with SESSION_INVALID and renew the session by calling
  //    `_sessionOpen`
  // 3. the session is renewed
  // 4. the second call fails with SESSION_INVALID which leads to a new
  //    unnecessary renewal
  _sessionOpenRetryOptions = {
    tries: 3,
    when: error => error?.code === 'HOST_IS_SLAVE' || isTransientConnectionError(error),
    onRetry: error => {
      if (error.code === 'HOST_IS_SLAVE') {
        this._setUrl({ ...this._url, hostname: formatHostname(error.params[0]) })
      }
    },
  }
  _sessionOpen = coalesceCalls(this._sessionOpen)
  // eslint-disable-next-line no-dupe-class-members
  async _sessionOpen() {
    const { user, password, sessionId } = this._auth

    this._sessionId = sessionId

    if (sessionId === undefined) {
      const params = [user, password]
      this._sessionId = await pRetry(
        () => this._interruptOnDisconnect(this._call('session.login_with_password', params)),
        this._sessionOpenRetryOptions
      )
    }

    const oldPoolRef = this._pool?.$ref

    // When the event loop is waiting for this session, compute its token
    // before fetching any record: the records fetched below are then newer
    // than the token and `_watchEvents` can use them instead of downloading
    // them again.
    //
    // What is shown first is requested along with the pool and its hosts: one
    // round trip, and one wave of connections, instead of two.
    this._sessionRecords = undefined
    let fromToken
    const records = { __proto__: null }
    if (this._watchEventsWaiting) {
      try {
        const sessionId = this._sessionId
        fromToken = await this._call('event.inject', [sessionId, 'session', sessionId])

        const watchedTypes = this._watchedTypes
        FIRST_TYPES.forEach(type => {
          if (type !== 'pool' && type !== 'host' && (watchedTypes === undefined || watchedTypes.includes(type))) {
            // on error, `_watchEvents` will fetch it
            records[type] = getFirstRecords(type, (method, args = []) =>
              this._call(method, [sessionId, ...args])
            ).catch(noop)
          }
        })
      } catch (error) {
        // `_watchEvents` will compute it and handle the error
      }
    }

    // Refresh the set of pool-member addresses so a later master failure can
    // fail over to a survivor. Best-effort: a failure here must not break the
    // (otherwise successful) session open.
    //
    // Sent along with the pool request: one round trip instead of two.
    let hosts
    const hostsRefreshed = ignoreErrors.call(
      this._call('host.get_all_records', [this._sessionId]).then(records => {
        hosts = records
        return this._refreshCandidateHostnames(map(records, host => host.address))
      })
    )

    // Similar to `(await this.getAllRecords('pool'))[0]` but prevents a
    // deadlock in case of error due to a pRetry calling _sessionOpen again
    const pools = await pRetry(
      () => this._call('pool.get_all_records', [this._sessionId]),
      this._sessionOpenRetryOptions
    )
    const poolRef = Object.keys(pools)[0]
    this._pool = this._wrapRecord('pool', poolRef, pools[poolRef])

    await hostsRefreshed

    if (fromToken !== undefined) {
      records.host = hosts
      records.pool = pools
      this._sessionRecords = { fromToken, records }
    }

    this.emit('sessionId', this._sessionId)

    // if the pool ref has changed, it means that the XAPI has been restarted or
    // it's not the same XAPI, we need to refetch the available types and reset
    // the event loop in that case
    if (this._pool.$ref !== oldPoolRef) {
      this._types = undefined
    }
  }

  // Uses introspection to list available types.
  //
  // Only fetched when needed, i.e. after the objects shown first: the response
  // is large (56 KiB) and nothing was displayed while it was downloaded.
  async _getTypes() {
    let types
    while ((types = this._types) === undefined) {
      const { $ref } = this._pool
      const methods = await this._call('system.listMethods')

      // unless the pool has changed meanwhile
      if (this._pool.$ref === $ref) {
        types = methods.filter(isGetAllRecordsMethod).map(method => method.slice(0, method.indexOf('.')))
        const lcToTypes = { __proto__: null }
        types.forEach(type => {
          const lcType = type.toLowerCase()
          if (lcType !== type) {
            lcToTypes[lcType] = type
          }
        })
        this._lcToTypes = lcToTypes
        this._types = types
      }
    }
    return types
  }

  _registerCandidateHostnames(hostnames) {
    for (const hostname of hostnames) {
      if (typeof hostname === 'string' && hostname !== '') {
        this._candidateHostnames.add(formatHostname(hostname))
      }
    }
  }

  // Replace the candidate set with the authoritative current pool membership
  // (from `host.get_all_records`) rather than union into it. Replacing prunes
  // ejected hosts, which matters because an ejected host is typically still
  // alive as its own standalone master and would answer a failover probe with
  // the same credentials, silently connecting us to the wrong pool. The
  // currently-connected target is preserved because `host.address` (the
  // pool-network address XAPI reports) is not guaranteed to be the address XO
  // actually used to reach the host (FQDN, management IP, NAT…).
  _refreshCandidateHostnames(hostnames) {
    this._candidateHostnames = new Set([this._url.hostname])
    this._registerCandidateHostnames(hostnames)
  }

  // Probe a single candidate address. Resolves with the hostname to connect to
  // (the candidate itself when it answers, or the master it points to when it
  // is a slave); rejects when the host cannot be reached or refuses the login.
  async _probeHost(hostname) {
    const { user, password } = this._auth
    // A probe must open a brand new session on another host, which requires
    // credentials. A sessionId-based connection has no reusable credentials (a
    // sessionId is bound to the host that issued it), so there is nothing to
    // fail over with.
    if (user === undefined || password === undefined) {
      throw new Error('cannot fail over to another pool member without user/password credentials')
    }

    const url = { ...this._url, hostname: formatHostname(hostname) }
    const transport = this._createTransport({
      dispatcher: this._undiciDispatcher,
      httpCompression: this._httpCompression,
      url,
    })
    try {
      const login = transport('session.login_with_password', [user, password])
      // Always log out once the host answers, even if that happens after the
      // probe already timed out: otherwise a slow-but-alive host leaks a
      // session. Chained to `login` (not to the timed-out result) so a late
      // success is still cleaned up.
      login.then(sessionId => ignoreErrors.call(transport('session.logout', [sessionId])), noop)
      await pTimeout.call(login, this._probeTimeout)
      // Reachable and willing to log us in: this host is (or has become) the
      // master, or a standalone host.
      return url.hostname
    } catch (error) {
      // A slave answers too: the pool is alive and it tells us where the
      // current master is. That is a successful probe.
      if (error?.code === 'HOST_IS_SLAVE') {
        return formatHostname(error.params[0])
      }
      throw error
    }
  }

  // Open a session, failing over to a surviving pool member when the current
  // target is unreachable at the transport level (typically: the master died
  // and HA promoted a new one, so the stored URL no longer answers).
  async _sessionOpenWithFailover() {
    try {
      return await this._sessionOpen()
    } catch (error) {
      // Only fail over on transport/connection failures. A XapiError means a
      // XAPI did answer: HOST_IS_SLAVE is already followed inside _sessionOpen,
      // and an auth failure (SESSION_AUTHENTICATION_FAILED) must fail fast
      // rather than be retried against every member.
      if (error instanceof XapiError) {
        throw error
      }

      // The current target just failed, so only probe the other members; if
      // there are none there is nothing to fail over to.
      const candidates = [...this._candidateHostnames].filter(hostname => hostname !== this._url.hostname)
      if (candidates.length === 0) {
        throw error
      }

      console.warn(`${this._humanId}: target unreachable, trying ${candidates.length} other pool member(s)`, {
        candidates,
        error,
      })

      // On total failure, surface the original connection error rather than the
      // aggregate of probe failures.
      return this._failoverToSurvivor(candidates, error)
    }
  }

  // Probe pool members in parallel and reopen the session against whichever
  // answers first; a slave redirects us to the current master via the
  // HOST_IS_SLAVE handling in `_probeHost`. Each probe is bounded by
  // `_probeTimeout`, so dead members fail fast while a live survivor wins the
  // race immediately. By default every known member is probed (including the
  // current target, in case the failure was a transient toolstack restart
  // rather than a dead host), which is what the event loop uses to recover
  // mid-session. Throws `fallbackError` when provided, otherwise the aggregate
  // probe failure, when no member answers.
  async _failoverToSurvivor(candidates = [...this._candidateHostnames], fallbackError) {
    let target
    try {
      target = await Promise.any(candidates.map(hostname => this._probeHost(hostname)))
    } catch (error) {
      throw fallbackError ?? error
    }
    if (target !== this._url.hostname) {
      console.warn(`${this._humanId}: failing over to ${target}`)
      this._setUrl({ ...this._url, hostname: target })
    }
    return this._sessionOpen()
  }

  async _getHostBackupAddress(host) {
    if (host === undefined) {
      host = await this.getRecord('host', this._pool.master)
    }

    let { address } = host

    const poolBackupNetwork = this._pool.other_config['xo:backupNetwork']
    if (poolBackupNetwork !== undefined) {
      const hostPifs = new Set(host.PIFs)
      try {
        const networkRef = await this._roCall('network.get_by_uuid', [poolBackupNetwork])
        const networkPifs = await this.getField('network', networkRef, 'PIFs')

        const backupNetworkPifRef = networkPifs.find(hostPifs.has, hostPifs)
        address = await this.getField('PIF', backupNetworkPifRef, 'IP')
      } catch (error) {
        console.warn('unable to get the host address linked to the pool backup network', poolBackupNetwork, error)
      }
    }

    if (this._reverseHostIpAddresses) {
      try {
        ;[address] = await fromCallback(dns.reverse, address)
      } catch (error) {
        console.warn('reversing host address', address, error)
      }
    }

    // if this the pool master and the address has not been changed by the conditions above,
    // use the current URL to avoid potential issues with internal addresses and NAT
    if (host.$ref === this._pool.master && address === host.address) {
      return this._url.hostname
    }

    return address
  }

  async getHostBackupUrl(host) {
    return Object.assign(new URL('http://localhost'), {
      ...this._url,
      hostname: await this._getHostBackupAddress(host),
    })
  }

  async _setHostAddressInUrl(url, host) {
    const poolBackupNetwork = this._pool.other_config['xo:backupNetwork']
    if (host === undefined && poolBackupNetwork === undefined) {
      const xapiUrl = this._url
      url.hostname = xapiUrl.hostname
      url.port = xapiUrl.port
      return
    }

    url.hostname = await this._getHostBackupAddress(host)
  }

  _setUrl(url) {
    const { hostname } = url
    url.hostnameRaw = hostname[0] === '[' ? hostname.slice(1, -1) : hostname

    this._humanId = `${this._auth.user ?? 'unknown'}@${url.hostname}`
    this._transport = this._createTransport({
      dispatcher: this._undiciDispatcher,
      httpCompression: this._httpCompression,
      url,
    })
    this._url = url
  }

  _addRecordToCache(type, ref, object) {
    object = this._wrapRecord(type, ref, object)

    // Finally freezes the object.
    freeze(object)

    const objects = this._objects
    const objectsByRef = this._objectsByRef

    // An object's UUID can change during its life.
    const prev = objectsByRef[ref]
    let prevUuid
    if (prev !== undefined && (prevUuid = prev.uuid) !== undefined && prevUuid !== object.uuid) {
      objects.remove(prevUuid)
    }

    this._objects.set(object.$id, object)
    objectsByRef[ref] = object

    if (type === 'pool') {
      this._pool = object

      const eventWatchers = this._eventWatchers
      getKeys(object.other_config).forEach(key => {
        const eventWatcher = eventWatchers[key]
        if (eventWatcher !== undefined) {
          delete eventWatchers[key]
          eventWatcher(object)
        }
      })
    } else if (type === 'task') {
      if (prev === undefined) {
        ++this._nTasks
      }

      const taskWatchers = this._taskWatchers
      const taskWatcher = taskWatchers?.[ref]
      if (taskWatcher !== undefined) {
        const result = getTaskResult(object)
        if (result !== undefined) {
          taskWatcher.resolve(result)
          delete taskWatchers[ref]
        }
      }
    }
  }

  async _replaceHostAddressInUrl(url) {
    try {
      // TODO: look for hostname in all addresses of this host (including all its PIFs)
      const host = (await this.getAllRecords('host')).find(host => host.address === url.hostname)
      if (host !== undefined) {
        await this._setHostAddressInUrl(url, host)
      }
    } catch (error) {
      console.warn('_replaceHostAddressInUrl', url, error)
    }
    return url
  }

  _processEvents(events) {
    const flush = this._objects.bufferEvents()
    events.forEach(event => {
      let type = event.class
      const lcToTypes = this._lcToTypes
      if (type in lcToTypes) {
        type = lcToTypes[type]
      }
      const { ref } = event
      if (event.operation === 'del') {
        this._removeRecordFromCache(type, ref)
      } else {
        this._addRecordToCache(type, ref, event.snapshot)
      }
    })
    flush()
  }

  // Fetches and emits the objects shown first: the pool, its hosts, its
  // storage and its VMs, without templates and snapshots.
  //
  // Nothing used to be emitted until every class was downloaded, which takes a
  // long time on a slow link or a big pool.
  //
  // `fetched`: records by class which have already been fetched, or are being
  // fetched
  //
  // Returns what `_refreshCachedRecords` needs to fetch the rest.
  async _fetchFirstRecords(types, fetched) {
    const first = { types: new Set(), vmRefs: undefined, ids: [] }
    const flush = this._objects.bufferEvents()
    await Promise.all(
      types.map(async type => {
        try {
          const isVm = type === 'VM'
          const records =
            (await fetched?.[type]) ?? (await getFirstRecords(type, (method, args) => this._roCall(method, args)))
          const refs = getKeys(records)
          refs.forEach(ref => {
            this._addRecordToCache(type, ref, records[ref])
            first.ids.push(this._objectsByRef[ref].$id)
          })
          if (isVm) {
            // templates and snapshots, and the VMs which no longer exist, are
            // handled with the rest
            first.vmRefs = refs
          } else {
            const existing = new Set(refs)
            const byRefs = this._objectsByRef
            getKeys(byRefs).forEach(ref => {
              if (byRefs[ref].$type === type && !existing.has(ref)) {
                this._removeRecordFromCache(type, ref)
              }
            })
            first.types.add(type)
          }
        } catch (error) {
          // fetched with the rest
          console.warn('_fetchFirstRecords', type, error)
        }
      })
    )
    flush()
    return first
  }

  // `first`: what `_fetchFirstRecords` already fetched
  async _refreshCachedRecords(types, first) {
    if (first !== undefined) {
      types = types.filter(type => !first.types.has(type))
    }

    const toRemoveByType = { __proto__: null }
    types.forEach(type => {
      toRemoveByType[type] = new Set()
    })
    const byRefs = this._objectsByRef
    getKeys(byRefs).forEach(ref => {
      const { $type } = byRefs[ref]
      const toRemove = toRemoveByType[$type]
      if (toRemove !== undefined) {
        toRemove.add(ref)
      }
    })

    const flush = this._objects.bufferEvents()
    await Promise.all(
      types.map(async type => {
        try {
          const toRemove = toRemoveByType[type]
          let records
          if (type === 'VM' && first?.vmRefs !== undefined) {
            // only what has not been fetched first
            first.vmRefs.forEach(ref => {
              toRemove.delete(ref)
            })
            records = await this._roCall('VM.get_all_records_where', [A_TEMPLATE])
          } else {
            records = await this._roCall(`${type}.get_all_records`)
          }
          const refs = getKeys(records)
          refs.forEach(ref => {
            toRemove.delete(ref)

            // we can bypass _processEvents here because they are all *add*
            // event and all objects are of the same type
            this._addRecordToCache(type, ref, records[ref])
          })
          toRemove.forEach(ref => {
            this._removeRecordFromCache(type, ref)
          })

          if (type === 'task') {
            this._nTasks = refs.length
          }
        } catch (error) {
          // there is nothing ideal to do here, do not interrupt event
          // handling
          if (error?.code !== 'MESSAGE_REMOVED') {
            console.warn('_refreshCachedRecords', type, error)
          }
        }
      })
    )

    // the objects emitted first refer to objects which were not there yet (a
    // VM to its disks…): emit them again for those who resolved these links
    if (first !== undefined) {
      const objects = this._objects
      first.ids.forEach(id => {
        if (objects.has(id)) {
          objects.touch(id)
        }
      })
    }

    flush()
  }

  _removeRecordFromCache(type, ref) {
    const byRefs = this._objectsByRef
    const object = byRefs[ref]
    if (object !== undefined) {
      this._objects.unset(object.$id)
      delete byRefs[ref]

      if (type === 'task') {
        --this._nTasks
      }
    }

    const taskWatchers = this._taskWatchers
    const taskWatcher = taskWatchers?.[ref]
    if (taskWatcher !== undefined) {
      const error = new Error('task has been destroyed before completion')
      error.task = object
      error.taskRef = ref
      taskWatcher.reject(error)
      delete taskWatchers[ref]
    }
  }

  // in low bandwidth mode, an action makes the event loop fetch events as usual
  // for a while, so that its effects are quickly visible
  _onAction(method) {
    if (!this._lowBandwidth || /^(?:event|session|task)\./.test(method)) {
      return
    }
    this._lastActionTimestamp = Date.now()
    const wake = this._wakeEventLoop
    if (wake !== undefined) {
      this._wakeEventLoop = undefined
      wake()
    }
  }

  _waitBeforeFetchingEvents() {
    const debounce = this._debounce
    if (!this._lowBandwidth || Date.now() - this._lastActionTimestamp < this._lowBandwidthActionWindow) {
      return pDelay(debounce)
    }
    return new Promise(resolve => {
      const timeout = setTimeout(resolve, this._lowBandwidthDebounce)
      this._wakeEventLoop = () => {
        clearTimeout(timeout)
        // still wait the usual debounce to group the events of the action
        setTimeout(resolve, debounce)
      }
    })
  }

  // low bandwidth mode: messages are not watched (the first `event.from` would
  // bring up to 10,000 of them at each connection), only the recent ones are
  // fetched, then the new ones periodically
  async _pollMessagesLowBandwidth(sessionId) {
    let since = new Date(Date.now() - this._lowBandwidthMessagesMaxAge)
    let lastReconciliation = Date.now()
    const formatDate = date =>
      date
        .toISOString()
        .replace(/[-]/g, '')
        .replace(/\.\d+Z$/, 'Z')
    while (this._sessionId === sessionId) {
      const startedAt = new Date(Date.now() - 60e3) // margin for clock skew
      try {
        const messages = await this._sessionCall('message.get_since', [formatDate(since)])
        const flush = this._objects.bufferEvents()
        try {
          for (const ref of getKeys(messages)) {
            this._addRecordToCache('message', ref, messages[ref])
          }

          // messages removed by other clients or by XAPI are not notified:
          // reconcile with the list of refs (~50 bytes per message) once an hour
          if (Date.now() - lastReconciliation > 60 * 60e3) {
            lastReconciliation = Date.now()
            const existing = new Set(await this._sessionCall('message.get_all', []))
            const byRefs = this._objectsByRef
            getKeys(byRefs).forEach(ref => {
              if (byRefs[ref].$type === 'message' && !existing.has(ref)) {
                this._removeRecordFromCache('message', ref)
              }
            })
          }
        } finally {
          flush()
        }
        since = startedAt
      } catch (error) {
        console.warn('_pollMessagesLowBandwidth', error)
      }
      await pDelay(this._lowBandwidthMessagesInterval)
    }
  }

  // read-only call, automatically retry in case of connection issues
  _roCall(method, args) {
    return pRetry(() => this._sessionCall(method, args), this._roCallRetryOptions)
  }

  _watchEvents = coalesceCalls(this._watchEvents)
  // eslint-disable-next-line no-dupe-class-members
  async _watchEvents() {
    {
      const watchedTypes = this._watchedTypes
      if (this._taskWatchers === undefined && (watchedTypes === undefined || watchedTypes.includes('task'))) {
        this._taskWatchers = { __proto__: null }
      }
    }

    // eslint-disable-next-line no-labels
    mainLoop: while (true) {
      if (this._resolveObjectsFetched === undefined) {
        this._objectsFetched = new Promise(resolve => {
          this._resolveObjectsFetched = resolve
        })
      }

      this._watchEventsWaiting = true
      await this._connected
      this._watchEventsWaiting = false

      // compute the initial token for the event loop
      //
      // we need to do this before the initial fetch to avoid losing events
      //
      // when the session has just been opened, it has already been done,
      // along with fetching the pool and its hosts
      //
      // `event.inject` needs an object to touch: the session is used because,
      // unlike the pool, it does not generate an event. With the pool, the
      // first `event.from` returned its whole record, which had just been
      // fetched.
      let { fromToken, records } = this._sessionRecords ?? {}
      this._sessionRecords = undefined
      if (fromToken === undefined) {
        const sessionId = this._sessionId
        try {
          fromToken = await this._sessionCall('event.inject', ['session', sessionId])
        } catch (error) {
          if (error?.code === 'MESSAGE_METHOD_UNKNOWN') {
            return this._watchEventsLegacy()
          }

          // the session has been renewed by this call: use the new one
          if (error?.code === 'HANDLE_INVALID' && this._sessionId !== sessionId) {
            continue
          }

          console.warn('_watchEvents', error)
          await pDelay(this._eventPollDelay)
          continue
        }
      }

      // initial fetch, what is shown first
      const watchedTypes = this._watchedTypes
      const knownTypes = watchedTypes ?? this._types
      const first = await this._fetchFirstRecords(
        knownTypes === undefined ? FIRST_TYPES : FIRST_TYPES.filter(type => knownTypes.includes(type)),
        records
      )

      let types
      try {
        // also required to process the events
        //
        // retried in place: starting over would fetch the first objects again
        types = await pRetry(() => this._getTypes(), { tries: 3 })
        if (watchedTypes !== undefined) {
          types = watchedTypes
        }
      } catch (error) {
        console.warn('_watchEvents', error)
        await pDelay(this._eventPollDelay)
        continue
      }
      if (this._lowBandwidth) {
        if (types.includes('message')) {
          const sessionId = this._sessionId
          if (this._messagesPollerSessionId !== sessionId) {
            this._messagesPollerSessionId = sessionId
            this._pollMessagesLowBandwidth(sessionId).catch(error => console.warn('_pollMessagesLowBandwidth', error))
          }
        }
        types = types.filter(type => !LOW_BANDWIDTH_UNWATCHED_TYPES.has(type))
      }

      // initial fetch, the rest
      //
      // not the messages: the token returned by `event.inject` has a message
      // generation of 0, so the first `event.from` returns them all (up to
      // 10,000, a few MB) and fetching them here would download them twice
      await this._refreshCachedRecords(
        types.filter(type => type !== 'message'),
        first
      )
      this._resolveObjectsFetched()
      this._resolveObjectsFetched = undefined
      // when messages are not watched, the first `event.from` does not bring them
      let messagesFetched = !types.includes('message')

      // event loop
      while (true) {
        await this._waitBeforeFetchingEvents()

        await this._connected

        let result
        try {
          // don't use _sessionCall because a session failure should break the
          // loop and trigger a complete refetch
          result = await this._call(
            'event.from',
            [
              this._sessionId,
              types,
              fromToken,
              EVENT_TIMEOUT + 0.1, // must be float for XML-RPC transport
            ],
            // the response can be large (all the messages of the pool after
            // connecting, a burst of changes) and take minutes on a slow link:
            // limiting its total duration to the long poll made XO resync
            // forever, the total timeout is now only a safety net
            //
            // XAPI only sends the headers once the events are ready, so an
            // unresponsive host is detected by `headersTimeout`, and a stalled
            // transfer by `bodyTimeout` (inactivity)
            60 * 60 * 1e3,
            { headersTimeout: EVENT_RESPONSE_TIMEOUT, bodyTimeout: EVENT_RESPONSE_TIMEOUT }
          )
          this._lastEventFetchedTimestamp = Date.now()
          this._watchEventsError = undefined
          this.emit('eventFetchingSuccess')
        } catch (error) {
          const code = error?.code
          if (code === 'EVENTS_LOST' || code === 'SESSION_INVALID') {
            // eslint-disable-next-line no-labels
            continue mainLoop
          }

          this.emit('eventFetchingError', error)
          this._watchEventsError = error
          console.warn('_watchEvents', error)

          // A connection-level failure (no XAPI answered, e.g. ECONNRESET)
          // means the current target became unreachable mid-session, typically
          // the master died and HA promoted a survivor. A XapiError, by
          // contrast, means a XAPI did answer, so it is not a reachability
          // problem and must not trigger a failover. Probe the known pool
          // members, reconnect to whichever answers, then restart the event
          // loop from the top (re-injecting and refetching against the new
          // master). Retry indefinitely until a survivor appears.
          if (!(error instanceof XapiError)) {
            while (true) {
              // If the connection was torn down (the user disconnected the
              // server) or already replaced (reconnected through another path)
              // while we waited, stop failing over and let the main loop
              // re-evaluate the current state instead of forcing a reconnection
              // the user may no longer want.
              const sessionIdAtFailure = this._sessionId
              await this._connected
              if (this._sessionId !== sessionIdAtFailure) {
                // eslint-disable-next-line no-labels
                continue mainLoop
              }
              try {
                await this._failoverToSurvivor()
                // eslint-disable-next-line no-labels
                continue mainLoop
              } catch (failoverError) {
                this._watchEventsError = failoverError
                console.warn('_watchEvents: no surviving pool member reachable yet, retrying', failoverError)
                await pDelay(this._eventPollDelay)
              }
            }
          }

          await pDelay(this._eventPollDelay)
          continue
        }

        fromToken = result.token

        if (!messagesFetched) {
          messagesFetched = true

          // cached messages (from a previous sync) which are not in this first
          // response no longer exist
          const refs = new Set(result.events.map(event => event.ref))
          const byRefs = this._objectsByRef
          getKeys(byRefs).forEach(ref => {
            if (byRefs[ref].$type === 'message' && !refs.has(ref)) {
              result.events.push({ class: 'message', operation: 'del', ref })
            }
          })
        }

        this._processEvents(result.events)

        // detect and fix disappearing tasks (e.g. when toolstack restarts)
        //
        // FIXME: only if 'task' in 'types
        if (result.valid_ref_counts.task !== this._nTasks) {
          await this._refreshCachedRecords(['task'])
        }
      }
    }
  }

  // This method watches events using the legacy `event.next` XAPI
  // methods.
  //
  // It also has to manually get all objects first.
  async _watchEventsLegacy() {
    if (this._resolveObjectsFetched === undefined) {
      this._objectsFetched = new Promise(resolve => {
        this._resolveObjectsFetched = resolve
      })
    }

    await this._connected

    const allTypes = await this._getTypes()
    const types = this._watchedTypes ?? allTypes

    // initial fetch
    await this._refreshCachedRecords(types)
    this._resolveObjectsFetched()
    this._resolveObjectsFetched = undefined

    await this._sessionCall('event.register', [types])

    // event loop
    const debounce = this._debounce
    while (true) {
      await pDelay(debounce)

      try {
        await this._connected
        this._processEvents(await this._roCall('event.next', undefined, EVENT_TIMEOUT * 1e3))
      } catch (error) {
        if (error?.code === 'EVENTS_LOST') {
          await ignoreErrors.call(this._sessionCall('event.unregister', [types]))
          return this._watchEventsLegacy()
        }

        console.warn('_watchEventsLegacy', error)
        await pDelay(this._eventPollDelay)
      }
    }
  }

  // Wrap a plain object record into an instance of a dedicated class (e.g. VM)
  //
  // This dedicated class contains the following helpers:
  // - `$<name>` fields: return the cached object(s) pointed by the `<name>` field
  // - `add_<name>(value)` async method: add a value to a set field
  // - `remove_<name>(value)` async method: remove a value from a set field
  // - `set_<name>(value)` async method: assign a value to a field
  // - `update_<name>(entry, value)` async method: set an entry of a map field to a value (remove if `null`)
  // - `update_<name>(entries)` async method: update entries of a map field
  _wrapRecord(type, ref, data) {
    const RecordsByType = this._RecordsByType
    let Record = RecordsByType[type]
    if (Record === undefined) {
      const fields = getKeys(data)
      const nFields = fields.length
      const xapi = this

      const getObjectByRef = ref => this._objectsByRef[ref]

      Record = defineProperty(
        function (ref, data) {
          defineProperties(this, {
            $id: { value: data.uuid ?? ref },
            $ref: { value: ref },
          })
          for (let i = 0; i < nFields; ++i) {
            const field = fields[i]
            this[field] = data[field]
          }
        },
        'name',
        {
          value: type,
        }
      )

      const getters = { $pool: getPool }
      const props = {
        $call: function (method, ...args) {
          return xapi.call(`${type}.${method}`, this.$ref, ...args)
        },
        $callAsync: function (method, ...args) {
          return xapi.callAsync(`${type}.${method}`, this.$ref, ...args)
        },
        $type: type,
        $xapi: xapi,
      }
      ;(function addMethods(object) {
        Object.getOwnPropertyNames(object).forEach(name => {
          // dont trigger getters (eg sessionId)
          const fn = Object.getOwnPropertyDescriptor(object, name).value
          if (typeof fn === 'function' && name.startsWith(type + '_')) {
            props['$' + name.slice(type.length + 1)] = function (...args) {
              return xapi[name](this.$ref, ...args)
            }
          }
        })
        const proto = Object.getPrototypeOf(object)
        if (proto !== null) {
          addMethods(proto)
        }
      })(xapi)
      fields.forEach(field => {
        props[`set_${field}`] = function (value) {
          return xapi.setField(this.$type, this.$ref, field, value)
        }

        const $field = (field in RESERVED_FIELDS ? '$$' : '$') + field

        const value = data[field]
        if (Array.isArray(value)) {
          if (value.length === 0 || Ref.is(value[0])) {
            getters[$field] = function () {
              const value = this[field]
              return value.length === 0 ? value : value.map(getObjectByRef)
            }
          }

          props[`add_${field}`] = function (value) {
            return xapi.call(`${type}.add_${field}`, this.$ref, value).then(noop)
          }
          props[`remove_${field}`] = function (value) {
            return xapi.call(`${type}.remove_${field}`, this.$ref, value).then(noop)
          }
        } else if (value !== null && typeof value === 'object') {
          getters[$field] = function () {
            const value = this[field]
            const result = {}
            getKeys(value).forEach(key => {
              result[key] = xapi._objectsByRef[value[key]]
            })
            return result
          }
          props[`update_${field}`] = function (entries, value) {
            return typeof entries === 'string'
              ? xapi.setFieldEntry(this.$type, this.$ref, field, entries, value)
              : xapi.setFieldEntries(this.$type, this.$ref, field, entries)
          }
        } else if (Ref.is(value)) {
          getters[$field] = function () {
            return xapi._objectsByRef[this[field]]
          }
        }
      })
      const descriptors = {}
      getKeys(getters).forEach(key => {
        descriptors[key] = {
          configurable: true,
          get: getters[key],
        }
      })
      getKeys(props).forEach(key => {
        descriptors[key] = {
          configurable: true,
          value: props[key],
          writable: true,
        }
      })
      defineProperties(Record.prototype, descriptors)

      RecordsByType[type] = Record
    }
    return new Record(ref, data)
  }
}

// Removes the optional leading `AbortSignal` (or `undefined`, an empty slot) from
// the arguments and passes it as the first parameter of `fn`
//
// A promise-toolbox `CancelToken` is no longer supported: it is rejected with a clear
// error instead of being taken as the next argument
function abortable(fn) {
  return function (...args) {
    const first = args[0]
    if (first != null && typeof first.throwIfRequested === 'function') {
      return Promise.reject(new TypeError('CancelToken is no longer supported, pass an AbortSignal instead'))
    }
    const signal = first == null || first instanceof AbortSignal ? (args.shift() ?? undefined) : undefined
    return fn.call(this, signal, ...args)
  }
}

// `getCache(args)` removes the cache (if any) from the arguments and returns it
//
// the cache key is computed from `getKeyArgs(args)`, the arguments which identify the call
function cachable(fn, getCache, getKeyArgs = args => args) {
  return async function (...args) {
    const cache = getCache(args)
    if (cache === undefined) {
      return fn.apply(this, args)
    }

    const key = this.computeCacheKey(...getKeyArgs(args))
    if (cache.has(key)) {
      return cache.get(key)
    }
    const promise = fn.apply(this, args)
    cache.set(key, promise)
    try {
      return promise
    } catch (error) {
      cache.delete(key)
      throw error
    }
  }
}

decorateClass(Xapi, {
  call: [
    cachable,
    args => {
      if (typeof args[0] !== 'string') {
        return args.shift()
      }
    },
  ],
  // arguments: `[signal, cache?, method, ...args]`, the signal slot is filled by `abortable`
  callAsync: compose([
    [
      cachable,
      args => {
        const maybeCache = args[1]
        if (typeof maybeCache !== 'string') {
          args.splice(1, 1)
          return maybeCache
        }
      },
      // the signal does not identify the call: same key as `call()`, with or without a signal
      args => args.slice(1),
    ],
    abortable,
  ]),
  getResource: abortable,
  putResource: abortable,
})

// ===================================================================

// The default value is a factory function.
export const createClient = opts => new Xapi(opts)
