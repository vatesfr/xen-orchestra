import assert from 'assert'
import pick from 'lodash/pick.js'
import { asyncEach } from '@vates/async-each'
import { BaseError } from 'make-error'
import { createLogger } from '@xen-orchestra/log'
import { createPgTransport } from '@xen-orchestra/xapi-pg/src/xo_pg.mjs'
import { createPredicate } from 'value-matcher'
import { decorateClass } from '@vates/decorate-with'
import { deduped } from '@vates/disposable/deduped.js'
import { synchronized } from 'decorator-synchronized'
import { defer } from 'golike-defer'
import { extractIdsFromSimplePattern } from '@xen-orchestra/backups/extractIdsFromSimplePattern.mjs'
import { fibonacci } from 'iterable-backoff'
import { networkInterfaces } from 'os'
import transports from 'xen-api/transports/index.mjs'
import { noSuchObject, incorrectState, operationFailed } from 'xo-common/api-errors.js'
import { parseDuration } from '@vates/parse-duration'
import { pDelay, ignoreErrors, timeout, TimeoutError } from 'promise-toolbox'
import { Task } from '@vates/task'
import Disposable from 'promise-toolbox/Disposable'

import * as XenStore from '../_XenStore.mjs'
import Xapi from '../xapi/index.mjs'
import { acquireRpuGuard, isRpuRunning } from '../_rpuGuard.mjs'
import { listRunningBackupJobs } from '../api/_backupGuard.mjs'
import { rpuCheck } from '../_rpuPrecheck.mjs'
import { noopRpuRecorder, noRpuResume, restoreRpuSetting } from '../_rpuRecovery.mjs'
import { getRpuTracesConfig, openRpuTrace } from '../_rpuObservability.mjs'
import { supportsRpuRecovery } from '../xapi/mixins/patching.mjs'
import xapiObjectToXo from '../xapi-object-to-xo.mjs'
import XapiStats from '../xapi-stats.mjs'
import { autoReconnect } from '../_xenServerAutoReconnect.mjs'
import { camelToSnakeCase, forEach, isEmpty, popProperty, serializeError } from '../utils.mjs'
import { Servers } from '../models/server.mjs'
import { DISCONNECTED_ERROR_CODE } from 'xen-api'

// ===================================================================

class PoolAlreadyConnected extends BaseError {
  constructor(poolId, connectedServerId, connectingServerId) {
    super('this pool is already connected')
    this.poolId = poolId
    this.connectedServerId = connectedServerId
    this.connectingServerId = connectingServerId
  }
}

const log = createLogger('xo:xo-mixins:xen-servers')
const MAX_TIMER_DELAY = 2 ** 31 - 1
const DEFAULT_LOAD_BALANCER_RE_ENABLE_DELAY = 30 * 60 * 1000 // 30 minutes, same as config.toml
const synchronizedLoadBalancerOperation = synchronized()(operation => operation())

// the enabled schedules of the backup jobs which concern, or may concern, the
// pool: the ones a rolling pool update disables
const listRpuSchedulesToDisable = (app, poolId, jobs, schedules) => {
  const jobsOfthePool = []
  jobs.forEach(({ id: jobId, vms }) => {
    if (vms.id !== undefined) {
      for (const vmId of extractIdsFromSimplePattern(vms)) {
        // try/catch to avoid `no such object`
        try {
          if (app.getObject(vmId).$poolId === poolId) {
            jobsOfthePool.push(jobId)
            break
          }
        } catch {}
      }
    } else {
      // Smart mode
      // For smart mode, we take a simplified approach:
      // - if smart mode is explicitly 'resident' or 'not resident' on pools, we
      //   check if it concerns this pool
      // - if not, the job may concern this pool so we add it to `jobsOfThePool`
      if (vms.$pool === undefined || createPredicate(vms.$pool)(poolId)) {
        jobsOfthePool.push(jobId)
      }
    }
  })
  return schedules.filter(schedule => jobsOfthePool.includes(schedule.jobId) && schedule.enabled)
}

export default class XenServers {
  constructor(app, { safeMode }) {
    this._objectConflicts = { __proto__: null } // TODO: clean when a server is disconnected.
    this._connectingXenServers = new Set()
    this._reconnectingXenServers = new Set()
    this._serverIdsByPool = { __proto__: null }
    this._stats = new XapiStats()
    this._xapis = { __proto__: null }
    this._app = app
    this._pendingRpuLoadBalancerReEnables = 0

    app.config.watchDuration('xapiMarkDisconnectedDelay', xapiMarkDisconnectedDelay => {
      this._xapiMarkDisconnectedDelay = xapiMarkDisconnectedDelay
    })

    app.hooks.on('clean', () => this._servers.rebuildIndexes())

    const connectServers = async () => {
      // Connects to existing servers.
      for (const server of await this._servers.get()) {
        if (server.enabled && this._getLiveStatus(server.id) === 'disconnected') {
          this.connectXenServer(server.id).catch(error => {
            log.warn('failed to connect to XenServer', {
              host: server.host,
              error,
            })
          })
        }
      }
    }
    app.hooks.on('core started', async () => {
      const serversDb = (this._servers = new Servers({
        connection: app._redis,
        namespace: 'server',
        indexes: ['host'],
        crypto: app.cryptoCredentials,
      }))

      app.hooks.emit('registerCollection', {
        collection: serversDb,
        type: 'server',
        decorate: this._decorateXenServer.bind(this),
      })

      app.addConfigManager(
        'xenServers',
        () => serversDb.get(),
        // An import happens while XO is running, so a server that is connected must keep its status
        servers =>
          serversDb
            .update(servers.map(server => ({ ...server, status: this._getLiveStatus(server.id) })))
            .then(connectServers)
      )
    })
    app.hooks.on('start', async () => {
      // at XO startup, set all servers as disconnected
      const servers = await this._servers.get()
      await this._servers.update(servers.map(server => ({ ...server, status: 'disconnected' })))

      // Add servers in XenStore
      if (!(await this._servers.exists())) {
        const key = 'vm-data/xen-servers'
        const xenStoreServers = await XenStore.read(key)
          .then(JSON.parse)
          .catch(() => [])
        for (const server of xenStoreServers) {
          await this.registerXenServer(server)
        }
        ignoreErrors.call(XenStore.rm(key))
      }

      if (!safeMode) {
        await connectServers()
      }
    })

    this._applianceUuid = Math.random().toString(36).slice(2)
    app.hooks.on('start', async () => {
      const value = (await XenStore.read('vm')).trim()
      assert(value.startsWith('/vm/'))
      this._applianceUuid = value.slice(4)
    })

    // TODO: disconnect servers on stop.
  }

  async registerXenServer({ allowUnauthorized = false, host, label, password, readOnly = false, username, httpProxy }) {
    // FIXME: We are storing passwords which is bad!
    //        Could we use tokens instead?
    // TODO: use plain objects
    const server = await this._servers.create({
      allowUnauthorized,
      enabled: true,
      host,
      httpProxy,
      label,
      password,
      readOnly,
      username,
      status: 'disconnected',
    })

    return server
  }

  async unregisterXenServer(id) {
    const server = await this.getXenServer(id)
    if (server.enabled) {
      await this.disconnectXenServer(id)
    }

    await this._servers.remove(id)
  }

  async updateXenServer(id, properties) {
    const server = await this.getXenServerWithCredentials(id)
    const xapi = this._xapis[id]

    const requireDisconnected = ['allowUnauthorized', 'host', 'httpProxy', 'password', 'username'].some(
      key => properties[key] !== undefined
    )
    if (requireDisconnected && xapi !== undefined && xapi.status !== 'disconnected') {
      throw new Error('this entry require disconnecting the server to update it')
    }

    let hasChanged = false

    // Changing any of these invalidates the persisted pool-member addresses:
    // they may point at a different pool now, so a stale slave list must not
    // survive the change (a live connection repopulates it within seconds).
    const CONNECTION_IDENTITY_KEYS = new Set(['allowUnauthorized', 'host', 'httpProxy', 'password', 'username'])
    let connectionIdentityChanged = false

    for (const key of [
      'allowUnauthorized',
      'enabled',
      'error',
      'host',
      'httpProxy',
      'label',
      'password',
      'poolNameDescription',
      'poolNameLabel',
      'username',
      'status',
    ]) {
      let value = properties[key]
      if (value !== undefined) {
        // if value is falsish pass undefined to the model to delete this property
        if (value === null || value === '') {
          value = undefined
        }
        if (value !== server[key]) {
          server[key] = value
          hasChanged = true
          if (CONNECTION_IDENTITY_KEYS.has(key)) {
            connectionIdentityChanged = true
          }
        }
      }
    }

    // Drop the stale pool-member addresses on a connection-identity change,
    // unless this very update is the internal refresh that carries a fresh list.
    if (
      connectionIdentityChanged &&
      properties.poolMembersAddresses === undefined &&
      server.poolMembersAddresses !== undefined
    ) {
      server.poolMembersAddresses = undefined
      hasChanged = true
    }

    // special handling for readOnly
    const { readOnly } = properties
    if (readOnly !== undefined && readOnly !== server.readOnly) {
      server.readOnly = readOnly
      if (xapi !== undefined) {
        xapi.readOnly = readOnly
      }
      hasChanged = true
    }

    // special handling for poolMembersAddresses (an array, compared by content)
    const { poolMembersAddresses } = properties
    if (
      poolMembersAddresses !== undefined &&
      JSON.stringify(poolMembersAddresses) !== JSON.stringify(server.poolMembersAddresses)
    ) {
      server.poolMembersAddresses = poolMembersAddresses.length > 0 ? poolMembersAddresses : undefined
      hasChanged = true
    }

    if (hasChanged) {
      await this._servers.update(server)
    }

    // an enabled server must not stay disconnected without retries, e.g. after
    // the user fixed its credentials or address
    //
    // only an update which can actually change the outcome of a connection may
    // (re-)arm the loop: `_connectXenServer` writes `{ error }` on every failed
    // attempt, and that bookkeeping write must not restart a loop which just
    // stopped on a permanent error (e.g. PoolAlreadyConnected), which would
    // retry forever, at full speed since each loop restarts its own backoff
    const canFixConnection = properties.enabled === true || connectionIdentityChanged
    if (canFixConnection && server.enabled && !this._connectingXenServers.has(id) && server.status === 'disconnected') {
      this._autoReconnectXenServer(id)
    }
  }

  async getXenServerWithCredentials(id) {
    const server = await this._servers.first(id)
    if (server === undefined) {
      throw noSuchObject(id, 'xenServer')
    }

    return server
  }

  getXenServerIdByObject(object, type) {
    if (typeof object === 'string') {
      object = this._app.getObject(object, type)
    }
    const { $pool: poolId } = object
    if (!poolId) {
      throw new Error(`object ${object.id} does not belong to a pool`)
    }

    const serverId = this._serverIdsByPool[poolId]
    if (serverId === undefined) {
      throw new Error(`no connection found for object ${object.id}`)
    }
    return serverId
  }

  // `dependents` maps the ref of a metrics object to the id of the object which owns it. `_onXenRemove`
  // does not clean it, so the owner may be gone when its metrics are processed, e.g. when the cached records
  // are refreshed: each type gets its own `get_all_records` snapshot, taken at a different time, so an owner
  // can be destroyed between the snapshot of its metrics and its own. Its removal already dropped its XO
  // object, nothing is left to rebuild, and throwing here would end the event loop of the whole pool.
  _onXenAdd(newXapiObjects, xapiIdsToXo, toRetry, conId, dependents, xapiObjects) {
    const conflicts = this._objectConflicts
    const objects = this._app._objects

    const serverIdsByPool = this._serverIdsByPool
    const self = this

    forEach(newXapiObjects, function handleObject(xapiObject, xapiId) {
      // handle pool UUID change
      if (xapiObject.$type === 'pool' && serverIdsByPool[xapiObject.$id] === undefined) {
        self._forgetXenServerPool(conId)
        serverIdsByPool[xapiObject.$id] = conId
      }

      // save pool name and description, and the pool-member addresses (so
      // master failover survives an XO restart), in the server properties
      if (xapiObject.$type === 'pool') {
        self
          .updateXenServer(serverIdsByPool[xapiId], {
            poolNameDescription: xapiObject.name_description,
            poolNameLabel: xapiObject.name_label,
            poolMembersAddresses: self._xapis[conId]?.candidateHostnames,
          })
          ::ignoreErrors()
      }

      const { $ref } = xapiObject

      const dependent = dependents[$ref]
      if (dependent !== undefined) {
        delete dependents[$ref]

        const owner = xapiObjects[dependent]
        if (owner === undefined) {
          return
        }
        return handleObject(owner, dependent)
      }

      try {
        const xoObject = xapiObjectToXo(xapiObject, dependents)
        if (!xoObject) {
          return
        }

        const xoId = xoObject.id
        const previousXoId = xapiIdsToXo[xapiId]
        // XO ID can change for the same XAPI ID (E.g. default template -> non-default template)
        // So we need to remove the old cache entry
        if (previousXoId !== undefined && previousXoId !== xoId) {
          objects.unset(previousXoId)
        }

        xapiIdsToXo[xapiId] = xoId

        const previous = objects.get(xoId, undefined)
        if (previous && previous._xapiRef !== $ref) {
          const conflicts_ = conflicts[xoId] || (conflicts[xoId] = { __proto__: null })
          conflicts_[conId] = xoObject
        } else {
          objects.set(xoId, xoObject)
        }
      } catch (error) {
        // only log the error if the object was already in `toRetry`
        //
        // otherwise there will be too many logs, some of them irrelevant (transient
        // and simply due to the order objects are processed)
        if (xapiId in toRetry) {
          const { $pool, $ref, $type, uuid } = xapiObject
          log.error('xapiObjectToXo', {
            error,
            xapiObject: { $pool: pick($pool, ['$ref', 'uuid']), $ref, $type, uuid },
          })
        }

        toRetry[xapiId] = xapiObject
      }
    })
  }

  _onXenRemove(xapiObjects, xapiIdsToXo, toRetry, conId) {
    const conflicts = this._objectConflicts
    const objects = this._app._objects

    forEach(xapiObjects, (_, xapiId) => {
      toRetry && delete toRetry[xapiId]

      const xoId = xapiIdsToXo[xapiId]
      if (!xoId) {
        // This object was not known previously.
        return
      }

      delete xapiIdsToXo[xapiId]

      const objConflicts = conflicts[xoId]
      if (objConflicts) {
        if (objConflicts[conId]) {
          delete objConflicts[conId]
        } else {
          objects.set(xoId, popProperty(objConflicts))
        }

        if (isEmpty(objConflicts)) {
          delete conflicts[xoId]
        }
      } else {
        objects.unset(xoId)
      }
    })
  }

  // starts a reconnection loop for a server left `enabled` but without a
  // Xapi instance, a state nothing else retries (see _xenServerAutoReconnect.mjs)
  _autoReconnectXenServer(id) {
    const reconnecting = this._reconnectingXenServers
    if (reconnecting.has(id)) {
      return
    }
    reconnecting.add(id)

    autoReconnect(id, {
      // `enable: false`: the loop must never overwrite a concurrent disable
      connect: id => this.connectXenServer(id, { enable: false }),
      delay: pDelay,
      getServer: id => this.getXenServer(id),
      isFatal: error => error instanceof PoolAlreadyConnected,
      isGone: error => noSuchObject.is(error),
      log,
    })
      .then(outcome => {
        log.info('auto-reconnect stopped', { serverId: id, outcome })
      })
      .catch(error => {
        log.error('auto-reconnect crashed', { serverId: id, error })
      })
      .finally(() => {
        reconnecting.delete(id)
      })
  }

  async connectXenServer(id, { enable = true } = {}) {
    const server = await this.getXenServerWithCredentials(id)
    // `_connectingXenServers` also guards against a concurrent connection
    // attempt for the same server, which would overwrite `_xapis[id]` and leak
    // a live connection
    const connecting = this._connectingXenServers.has(id)
    if (this._xapis[id] !== undefined || connecting) {
      throw incorrectState({
        actual: connecting ? 'connecting' : this._xapis[id].status,
        expected: 'disconnected',
        object: server.id,
        property: 'status',
      })
    }
    this._connectingXenServers.add(id)
    try {
      await this._connectXenServer(id, server, { enable })
    } finally {
      this._connectingXenServers.delete(id)
    }
  }

  async _connectXenServer(id, server, { enable }) {
    const { config } = this._app
    let { poolMarkingInterval, poolMarkingMaxAge, poolMarkingPrefix, ...xapiOptions } = config.get('xapiOptions')
    const pgOptions = xapiOptions?.pg
    const pgUrl = pgOptions?.pgUrl
    let pgPoolTeardown
    if (pgUrl) {
      // connect to PG before connecting to XAPI, so that PG error don't get mixed up with XAPI connection errors.
      ;[xapiOptions.transport, pgPoolTeardown] = await createPgTransport(pgUrl, transports['json-rpc'], pgOptions)
    }
    let xapi
    try {
      await this.updateXenServer(id, { status: 'connecting', enabled: enable ? true : undefined })
      poolMarkingInterval = parseDuration(poolMarkingInterval)
      poolMarkingMaxAge = parseDuration(poolMarkingMaxAge)
      xapi = this._xapis[server.id] = new Xapi({
        allowUnauthorized: server.allowUnauthorized,
        readOnly: server.readOnly,

        ...xapiOptions,
        httpProxy: server.httpProxy,
        guessVhdSizeOnImport: config.get('guessVhdSizeOnImport'),

        auth: {
          user: server.username,
          password: server.password,
        },
        // Persisted pool-member addresses so that, after an XO restart, the
        // connection can still fail over to a surviving master even when the
        // configured `host` is the dead one (e.g. XO is HA-restarted on the very
        // pool whose master just died).
        candidateHostnames: server.poolMembersAddresses,
        url: server.host,
        watchEvents: false,
      })
    } catch (error) {
      await pgPoolTeardown?.()
      throw error
    }
    if (pgPoolTeardown !== undefined) xapi.once('disconnected', pgPoolTeardown)

    // A connection that was closed, or replaced by a newer one, must no longer change the state of its server.
    const isCurrent = () => this._xapis[server.id] === xapi

    try {
      await xapi.connect()

      // requesting disconnection on the connecting server
      if (!isCurrent()) {
        await xapi.disconnect()::ignoreErrors()
        await this.updateXenServer(id, { status: 'disconnected' })
        return
      }

      const serverIdsByPool = this._serverIdsByPool
      const poolId = xapi.pool.$id
      if (serverIdsByPool[poolId] !== undefined) {
        throw new PoolAlreadyConnected(poolId, serverIdsByPool[poolId], server.id)
      }

      serverIdsByPool[poolId] = server.id

      xapi.xo = (() => {
        const conId = server.id

        // Maps ids of XAPI objects to ids of XO objects.
        const xapiIdsToXo = { __proto__: null }

        // Map of XAPI objects which failed to be transformed to XO
        // objects.
        //
        // At each `finish` there will be another attempt to transform
        // until they succeed.
        let toRetry
        let toRetryNext = { __proto__: null }

        const dependents = { __proto__: null }

        const onAddOrUpdate = objects => {
          this._onXenAdd(objects, xapiIdsToXo, toRetryNext, conId, dependents, xapi.objects.all)
        }
        const onRemove = objects => {
          this._onXenRemove(objects, xapiIdsToXo, toRetry, conId, dependents)
        }

        const onFinish = () => {
          if (!isEmpty(toRetry)) {
            onAddOrUpdate(toRetry)
            toRetry = null
          }

          if (!isEmpty(toRetryNext)) {
            toRetry = toRetryNext
            toRetryNext = { __proto__: null }
          }
        }

        const { objects } = xapi

        const addObject = object => {
          // TODO: optimize.
          onAddOrUpdate({ [object.$id]: object })
          return xapiObjectToXo(object, dependents)
        }

        const markPool = async () => {
          const now = Date.now()

          // cannot mark the pool if it is read-only
          if (xapi.readOnly) {
            return
          }

          const { pool } = xapi

          try {
            await asyncEach(Object.entries(pool.other_config), ([key, value]) => {
              if (key.startsWith(poolMarkingPrefix)) {
                const { lastConnected } = JSON.parse(value)
                if (now - lastConnected > poolMarkingMaxAge) {
                  return pool.update_other_config(key, null)
                }
              }
            })

            const publicUrl = config.getOptional('http.publicUrl')
            const info = {
              lastConnected: now,
              publicUrl,
            }
            if (publicUrl === undefined) {
              info.networkInterfaces = networkInterfaces()
              delete info.networkInterfaces.lo
            }

            await pool.update_other_config(poolMarkingPrefix + this._applianceUuid, JSON.stringify(info))
          } catch (error) {
            log.warn('markPool', { error })
          }
        }
        let markPoolHandle

        return {
          httpRequest: this._app.httpRequest.bind(this),

          install() {
            objects.on('add', onAddOrUpdate)
            objects.on('update', onAddOrUpdate)
            objects.on('remove', onRemove)
            objects.on('finish', onFinish)

            onAddOrUpdate(objects.all)

            markPool()
            markPoolHandle = setInterval(markPool, poolMarkingInterval)
          },
          uninstall() {
            clearInterval(markPoolHandle)

            objects.removeListener('add', onAddOrUpdate)
            objects.removeListener('update', onAddOrUpdate)
            objects.removeListener('remove', onRemove)
            objects.removeListener('finish', onFinish)

            onRemove(objects.all)
          },

          addObject,
          getData: (id, key) => {
            const value = (typeof id === 'string' ? xapi.getObject(id) : id).other_config[`xo:${camelToSnakeCase(key)}`]
            return value && JSON.parse(value)
          },
          setData: async (id, key, value) => {
            key = `xo:${camelToSnakeCase(key)}`
            value = value !== null ? JSON.stringify(value) : value

            const object = await xapi.getObject(id)
            if (object.other_config[key] === (value === null ? undefined : value)) {
              return
            }

            await object.update_other_config(key, value)

            // Register the updated object.
            xapi.waitObject(id, addObject)
          },
          getXenServerIdByObject: this.getXenServerIdByObject.bind(this),
          getXenServerWithCredentials: this.getXenServerWithCredentials.bind(this),
        }
      })()

      xapi.xo.install()
      xapi.watchEvents()

      const _updateXenServer = (id, props) => {
        this.updateXenServer(id, props)::ignoreErrors()
      }

      // the grace period must not outlive this connection: forgetting the pool
      // and marking the server `connecting` would hit the next connection of
      // this server, or stop the auto-reconnect loop which waits for
      // `disconnected`
      let markDisconnectedTimeout
      const onEventFetchingError = () => {
        if (!isCurrent()) {
          return
        }

        markDisconnectedTimeout = setTimeout(() => {
          xapi.xo.uninstall()

          // switch server status from connected to connecting
          this._forgetXenServerPool(server.id)
          _updateXenServer(server.id, { status: 'connecting' })
        }, this._xapiMarkDisconnectedDelay)
        xapi.once('eventFetchingSuccess', () => {
          if (!isCurrent()) {
            return
          }

          xapi.once('eventFetchingError', onEventFetchingError)
          if (serverIdsByPool[poolId] === undefined) {
            // the pool may now be known under another identifier, `install()`
            // replays the pool object which registers it under the right one
            serverIdsByPool[poolId] = server.id
            xapi.xo.install()
            _updateXenServer(server.id, { error: null, status: 'connected' })
          } else {
            clearTimeout(markDisconnectedTimeout)
          }
        })
      }
      xapi.once('eventFetchingError', onEventFetchingError)

      xapi.once('disconnected', async () => {
        clearTimeout(markDisconnectedTimeout)
        xapi.xo.uninstall()
        this._app.emit('server:disconnected', { server, xapi })
        if (!isCurrent()) {
          return
        }

        delete this._xapis[server.id]
        this._forgetXenServerPool(server.id)
        const _server = await this.getXenServerWithCredentials(id)
        if (_server.status !== 'disconnected') {
          await this.updateXenServer(server.id, { status: 'disconnected' })
        }

        // a failed event loop leaves no other trace, the next successful connection clears it
        const { watchEventsError } = xapi
        if (watchEventsError !== undefined) {
          await this.updateXenServer(server.id, { error: serializeError(watchEventsError) })
        }

        // deliberate disconnections set `enabled` to false beforehand, in
        // which case the loop stops on its own
        this._autoReconnectXenServer(server.id)
      })

      try {
        await timeout.call(xapi._interruptOnDisconnect(xapi.objectsFetched), this._xapiMarkDisconnectedDelay)
      } catch (error) {
        if (!(error instanceof TimeoutError)) {
          throw error
        }
        log.warn('objects take too long to fetch', { id, xapiMarkDisconnectedDelay: this._xapiMarkDisconnectedDelay })
        throw operationFailed({ objectId: id, code: 'TIMEOUT_CONNECT_SERVER' })
      }

      this._app.emit('server:connected', { server, xapi })
      await this.updateXenServer(id, { error: null, status: 'connected' })::ignoreErrors()
    } catch (error) {
      delete this._xapis[server.id]
      this._forgetXenServerPool(server.id)
      await xapi.disconnect()::ignoreErrors()
      await pgPoolTeardown?.()

      // `_interruptOnDisconnect` rejects the pending call when the connection is
      // closed: the attempt was aborted, and the disconnection handles the status
      if (error.code === DISCONNECTED_ERROR_CODE) {
        throw error
      }

      await this.updateXenServer(id, { status: 'disconnected' })

      const serializedError = serializeError(error)

      // avoid a database write per auto-reconnect attempt when the error did not change
      const previousError = server.error
      if (previousError?.code !== serializedError.code || previousError?.message !== serializedError.message) {
        await this.updateXenServer(id, { error: serializedError })::ignoreErrors()
      }

      // permanent errors: retrying is pointless, do not start the loop
      if (!(error instanceof PoolAlreadyConnected) && error?.code !== 'SESSION_AUTHENTICATION_FAILED') {
        this._autoReconnectXenServer(id)
      }

      throw error
    }
  }

  // Removes every pool this server is registered as the connection of.
  //
  // The pool is looked up by server instead of by identifier because a pool
  // UUID can change during the life of a connection (see `_onXenAdd`): a
  // mapping left behind would make every subsequent connection to that pool
  // fail with `PoolAlreadyConnected`, including the ones of this very server.
  _forgetXenServerPool(serverId) {
    const serverIdsByPool = this._serverIdsByPool
    for (const poolId of Object.keys(serverIdsByPool)) {
      if (serverIdsByPool[poolId] === serverId) {
        delete serverIdsByPool[poolId]
      }
    }
  }

  _getLiveStatus(id) {
    if (this._connectingXenServers.has(id)) {
      return 'connecting'
    }

    if (this._xapis[id] !== undefined) {
      // during the grace period, the connection is kept but its pool is forgotten
      return Object.values(this._serverIdsByPool).includes(id) ? 'connected' : 'connecting'
    }

    return 'disconnected'
  }

  async disconnectXenServer(id) {
    // throw no such object if the server does not exist
    const server = await this.getXenServer(id)
    const status = server.status
    if (status === 'disconnected' && !server.enabled) {
      throw incorrectState({
        actual: status,
        expected: ['connected', 'connecting'],
        object: id,
        property: 'status',
      })
    }

    await this.updateXenServer(id, {
      enabled: false,
      status: status === 'disconnected' ? undefined : 'disconnecting',
    })

    /**
     * if the server is enabled but disconnected, xapi is undefined
     * @type {Xapi | undefined}
     */
    const xapi = this._xapis[id]
    delete this._xapis[id]

    this._forgetXenServerPool(id)

    await xapi?.disconnect()
    if (status !== 'disconnected') {
      await this.updateXenServer(id, { status: 'disconnected' })
    }
  }

  getAllXapis() {
    return this._xapis
  }

  // Returns the XAPI connection associated to an object.
  getXapi(object, type) {
    return this._xapis[this.getXenServerIdByObject(object, type)]
  }

  // returns the XAPI object corresponding to an XO object/ID
  getXapiObject(xoObjectOrId, xoType) {
    const xoObject = typeof xoObjectOrId === 'string' ? this._app.getObject(xoObjectOrId, xoType) : xoObjectOrId
    return this.getXapi(xoObject).getObjectByRef(xoObject._xapiRef)
  }

  _decorateXenServer(server) {
    const xapis = this._xapis

    const lastEventFetchedTimestamp = xapis[server.id]?.lastEventFetchedTimestamp
    if (
      lastEventFetchedTimestamp !== undefined &&
      Date.now() > lastEventFetchedTimestamp + this._xapiMarkDisconnectedDelay &&
      xapis[server.id].watchEventsError !== undefined
    ) {
      server.error = serializeError(xapis[server.id].watchEventsError)
    }
    const xapi = xapis[server.id]
    if (server.status === 'connected' && xapi !== undefined) {
      server.poolId = xapi.pool.uuid
      try {
        server.master = xapi.getObjectByRef(xapi.pool.master).uuid
      } catch (error) {
        // Hosts may not be loaded
        if (!noSuchObject.is(error)) {
          throw error
        }
      }
    }
    if (server.label === undefined) {
      server.label = server.poolNameLabel
    }

    // Do not expose password.
    delete server.password

    return server
  }

  async getAllXenServers() {
    const servers = await this._servers.get()
    servers.forEach(this._decorateXenServer, this)
    return servers
  }

  getXapiVmStats(vmId, granularity) {
    return this._stats.getVmStats(this.getXapi(vmId), vmId, granularity)
  }

  getXapiHostStats(hostId, granularity) {
    return this._stats.getHostStats(this.getXapi(hostId), hostId, granularity)
  }

  getXapiSrStats(srId, granularity) {
    return this._stats.getSrStats(this.getXapi(srId), srId, granularity)
  }

  getXapiPoolStats(poolId, granularity) {
    return this._stats.getPoolStats(this.getXapi(poolId), granularity)
  }

  async getXenServer(id) {
    const server = await this.getXenServerWithCredentials(id)
    this._decorateXenServer(server)
    return server
  }

  async mergeXenPools(sourcePoolId, targetPoolId, force = false) {
    const sourceXapi = this.getXapi(sourcePoolId)
    const {
      _auth: { user, password },
      _url: { hostnameRaw },
    } = this.getXapi(targetPoolId)

    // We don't want the events of the source XAPI to interfere with
    // the events of the new XAPI.
    sourceXapi.xo.uninstall()

    try {
      await sourceXapi.joinPool(hostnameRaw, user, password, force)
    } catch (e) {
      sourceXapi.xo.install()

      throw e
    }

    this.unregisterXenServer(this._serverIdsByPool[sourcePoolId])::ignoreErrors()
  }

  async detachHostFromPool(hostId) {
    const xapi = this.getXapi(hostId)
    const poolId = xapi.pool.$id
    const { address } = xapi.getObject(hostId)

    await xapi.ejectHostFromPool(hostId)

    this.getXenServerWithCredentials(this._serverIdsByPool[poolId])
      .then(async properties => {
        const { id } = await this.registerXenServer({
          ...properties,
          host: address,
        })

        for (const delay of fibonacci()
          .take(5)
          .toMs()
          .map(d => d * 60)) {
          await pDelay(delay)
          try {
            await this.connectXenServer(id)
            break
          } catch (error) {
            if (!(error instanceof PoolAlreadyConnected) && error.code !== 'EHOSTUNREACH') {
              throw error
            }
          }
        }
      })
      ::ignoreErrors()
  }

  _getRpuLoadBalancerSuspension() {
    const state = { shouldReEnable: false }
    return new Disposable(() => state.shouldReEnable && this._loadRpuLoadBalancer(state.autoload), state)
  }

  // loads again the plugin a rolling pool update unloaded, `autoload` as the
  // run found it
  _loadRpuLoadBalancer(autoload) {
    const app = this._app
    return synchronizedLoadBalancerOperation(async () => {
      const plugin = await app.getOptionalPlugin('load-balancer')
      if (plugin?.loaded) {
        return
      }
      if (autoload && plugin?.autoload === false) {
        throw new Error(
          'not re-enabling the load balancer plugin because its autoload has been disabled during the suspension'
        )
      }
      await app.loadPlugin('load-balancer')
    })
  }

  _releaseRpuLoadBalancer(suspension, pool, recorder) {
    const { reEnableDelay, shouldReEnable } = suspension.value
    // not taken over, a plugin a previous attempt left unloaded stays in the
    // record
    if (!shouldReEnable) {
      return suspension.dispose()
    }
    // loading the plugin again is now up to the timer below, held in memory as
    // after any run: no work left in the record
    recorder.settingRestored('loadBalancer')

    const poolId = pool.id
    const task = this._app.tasks.create({
      name: 'Waiting before re-enabling the load balancer',
      objectId: poolId,
      poolId,
      poolName: pool.name_label,
    })
    this._pendingRpuLoadBalancerReEnables++
    task
      .run(async () => {
        await pDelay(reEnableDelay).unref()
        await suspension.dispose()
      })
      .catch(error => {
        log.warn('failed to re-enable the load balancer after a rolling pool update', { error, poolId })
      })
      .finally(() => {
        this._pendingRpuLoadBalancerReEnables--
      })
  }

  /**
   * Whether the load balancer plugin, unloaded by a rolling pool update, is waiting for `loadBalancerReEnableDelay`
   * before being loaded again: xo-server restores it by itself, it is not a setting a run left changed.
   *
   * @returns {boolean}
   */
  isRpuLoadBalancerReEnablePending() {
    return this._pendingRpuLoadBalancerReEnables > 0
  }

  // `leftUnloaded`: the plugin as a previous attempt of the run left it
  async _suspendRpuLoadBalancer($defer, pool, recorder, leftUnloaded) {
    const app = this._app
    const suspension = this._getRpuLoadBalancerSuspension()
    const state = suspension.value
    $defer(() => this._releaseRpuLoadBalancer(suspension, pool, recorder))

    await synchronizedLoadBalancerOperation(async () => {
      // an absent plugin keeps its entry: it may just not be registered yet,
      // xo-server serves the API before it registers the plugins
      const plugin = await app.getOptionalPlugin('load-balancer')
      // the timer which would have loaded it again was lost with xo-server
      const leftByPreviousAttempt =
        plugin !== undefined && !plugin.loaded && leftUnloaded !== undefined && !state.shouldReEnable
      if (plugin?.loaded || leftByPreviousAttempt) {
        const { autoload } = plugin.loaded ? plugin : leftUnloaded
        let reEnableDelay
        try {
          reEnableDelay = app.config.getDuration('loadBalancerReEnableDelay')
          if (!Number.isSafeInteger(reEnableDelay) || reEnableDelay < 0 || reEnableDelay > MAX_TIMER_DELAY) {
            throw new RangeError(
              `loadBalancerReEnableDelay must be an integer between 0 and ${MAX_TIMER_DELAY} milliseconds`
            )
          }
        } catch (error) {
          log.warn(`invalid loadBalancerReEnableDelay, using default (${DEFAULT_LOAD_BALANCER_RE_ENABLE_DELAY} ms)`, {
            error,
          })
          reEnableDelay = DEFAULT_LOAD_BALANCER_RE_ENABLE_DELAY
        }
        // intent on disk first: a refused write must not leave a re-enabling pending
        await recorder.settingChangedByRun('loadBalancer', { autoload })
        state.autoload = autoload
        state.reEnableDelay = reEnableDelay
        state.shouldReEnable = true
        if (plugin.loaded) {
          await app.unloadPlugin('load-balancer')
        }
      }
    })
  }

  // never throws
  _restoreRpuWlb(xapi, pool, recorder) {
    return restoreRpuSetting(recorder, 'wlb', () => xapi.call('pool.set_wlb_enabled', pool._xapiRef, true))
  }

  /**
   * Best-effort restoration of what an incomplete rolling pool update left changed, through the restorations of the
   * run itself: the pool first (see `restoreRpuLeftovers` of the XAPI), then WLB, the load balancer plugin and the
   * backup schedules.
   *
   * Only restores: a failure is logged, leaves its item as it was and does not prevent the next restorations. Never
   * throws.
   *
   * @param {object} pool - XO pool object
   * @param {object} params
   * @param {object} params.record - Recovery record of the run
   * @param {Array<{ type: string, id: string }>} params.items - What is left unrestored, see `listUnrestoredItems`
   * @param {object} params.recorder - Recorder of `record`
   * @returns {Promise<void>}
   */
  async restoreRpuLeftovers(pool, { record, items, recorder }) {
    const idsOf = type => items.filter(item => item.type === type).map(item => item.id)

    try {
      await this.getXapi(pool).restoreRpuLeftovers({ record, items, recorder })
    } catch (error) {
      // the pool is no longer connected
      log.warn('failed to restore what a rolling pool update left changed in the pool', { error })
      Task.warning(`failed to restore what the rolling pool update left changed in the pool: ${error.message}`)
    }

    if (idsOf('wlb').length > 0) {
      // the restoration of the pool may have lasted minutes, and the master
      // reconnected meanwhile
      await restoreRpuSetting(recorder, 'wlb', () =>
        this.getXapi(pool).call('pool.set_wlb_enabled', pool._xapiRef, true)
      )
    }
    if (idsOf('loadBalancer').length > 0) {
      await restoreRpuSetting(recorder, 'loadBalancer', () =>
        this._loadRpuLoadBalancer(record.changedByRun.loadBalancer.autoload)
      )
    }
    const scheduleIds = idsOf('schedule')
    if (scheduleIds.length > 0) {
      try {
        const restorations = []
        const schedules = await this._app.getAllSchedules()
        this._restoreRpuSchedules(restoration => restorations.push(restoration), recorder, scheduleIds, schedules)
        for (const restoration of restorations) {
          await restoration()
        }
      } catch (error) {
        log.warn('failed to restore the backup schedules a rolling pool update left disabled', { error })
        Task.warning(`failed to restore the backup schedules the rolling pool update left disabled: ${error.message}`)
      }
    }
  }

  // the schedules a previous attempt of the run disabled stay disabled until
  // the end of this one
  _restoreRpuSchedules($defer, recorder, scheduleIds, schedules) {
    for (const id of scheduleIds) {
      const schedule = schedules.find(_ => _.id === id)
      if (schedule?.enabled === false) {
        $defer(() =>
          restoreRpuSetting(recorder, 'schedules', () => this._app.updateSchedule({ ...schedule, enabled: true }), id)
        )
      } else {
        // deleted or enabled again since: nothing left to restore, before an
        // enabled one is recorded again
        recorder.settingRestored('schedules', id)
      }
    }
  }

  /**
   * Updates the hosts of the pool one at a time, the backup schedules of the pool are disabled meanwhile.
   *
   * @param {Function} $defer - Injected by the `defer` decorator
   * @param {object} pool - XO pool object
   * @param {object} [opts]
   * @param {boolean} [opts.acceptCurrentStateAsBaseline] - Start even though the master is already up to date while
   *   another host is not, ie from a partially updated pool, otherwise such an update is refused with an
   *   `incorrectState` error (property `partiallyUpdatedPool`). Only checked on XCP-ng and XenServer 8.4+: older
   *   XenServer and CH pools are updated without this check
   * @param {boolean} [opts.bypassBackupCheck] - Skip the backup guard, the bypass is logged
   * @param {boolean} [opts.rebootVm] - Accept the VM reboots required by the update guidances (XenServer 8.4+),
   *   otherwise such an update is refused with an `incorrectState` error
   * @param {Task} [opts.parentTask] - Run as a subtask of this task instead of as a new root task
   * @param {boolean} [opts.shutdownPinnedVms] - Shut down the VMs that cannot be migrated before their host reboots
   * @throws {Error} `forbiddenOperation` if a backup runs or may run on the pool
   * @throws {Error} `incorrectState` (property `rollingUpdateRecovery`) if a previous run left a recovery record, only on
   *   XCP-ng and XenServer 8.4+ where a run keeps one
   */
  async rollingPoolUpdate(
    $defer,
    pool,
    { acceptCurrentStateAsBaseline, bypassBackupCheck, rebootVm, parentTask, shutdownPinnedVms } = {}
  ) {
    const app = this._app
    const poolId = pool.id
    await app.checkFeatureAuthorization('ROLLING_POOL_UPDATE')
    await app.backupGuard(poolId, { bypassBackupCheck, operation: 'rollingPoolUpdate' })
    const [schedules, jobs] = await Promise.all([app.getAllSchedules(), app.getAllJobs('backup')])

    $defer(acquireRpuGuard(poolId, 'rollingPoolUpdate'))

    // strict write before any side effect: if the record cannot be persisted,
    // an interruption could not be reported, so the run must not start. A pool
    // without recovery runs without a record, as it did before recovery existed
    const recorder = supportsRpuRecovery(this.getXapi(pool).pool.$master)
      ? await app.startRpuRecoveryRun(poolId, {
          acceptCurrentStateAsBaseline,
          rebootVm,
          bypassBackupCheck,
          shutdownPinnedVms,
        })
      : noopRpuRecorder

    return this._runRollingPoolUpdate($defer, pool, {
      jobs,
      options: { acceptCurrentStateAsBaseline, rebootVm, shutdownPinnedVms },
      parentTask,
      recorder,
      schedules,
    })
  }

  /**
   * Lists the checks a rolling pool update of the pool would go through, the failed ones included, with the same
   * functions the start calls. Changes nothing and creates no task.
   *
   * @param {string} poolId
   * @returns {Promise<object[]>} One `{ id, result, liftedBy?, objects }` per check. `result` is `passed`, `blocking`
   *   (the start refuses the pool, unless called with the option `liftedBy`) or `info` (the start goes on).
   *   `objects`: the `{ type, id, reason? }` the check concerns, empty when it passes
   */
  async getRollingUpdatePrecheck(poolId) {
    const app = this._app
    const xapi = this.getXapi(poolId)
    const poolObject = { type: 'pool', id: poolId }
    // a pool without recovery keeps no record, the start does not look for one
    const supportsRecovery = supportsRpuRecovery(xapi.pool.$master)
    const [licensed, jobs, schedules, loadBalancer, recovery, xapiChecks] = await Promise.all([
      app.hasFeatureAuthorization('ROLLING_POOL_UPDATE'),
      app.getAllJobs('backup'),
      app.getAllSchedules(),
      app.getOptionalPlugin('load-balancer'),
      supportsRecovery ? app.getRollingUpdateRecovery(poolId) : undefined,
      xapi.getRollingUpdatePrecheck(),
    ])
    return [
      rpuCheck('license', 'blocking', licensed ? [] : [poolObject]),
      rpuCheck('runningRollingOperation', 'blocking', isRpuRunning(poolId) ? [poolObject] : []),
      ...(supportsRecovery
        ? [
            rpuCheck(
              'rollingUpdateRecovery',
              'blocking',
              recovery !== undefined ? [{ ...poolObject, reason: recovery.status }] : []
            ),
          ]
        : []),
      rpuCheck(
        'runningBackups',
        'blocking',
        listRunningBackupJobs(app, poolId, jobs).map(({ id, mayRun }) => ({
          type: 'job',
          id,
          reason: mayRun ? 'mayRun' : 'running',
        })),
        'bypassBackupCheck'
      ),
      ...xapiChecks,
      rpuCheck('pausedLoadBalancer', 'info', loadBalancer?.loaded ? [poolObject] : []),
      rpuCheck(
        'pausedSchedules',
        'info',
        listRpuSchedulesToDisable(app, poolId, jobs, schedules).map(({ id }) => ({ type: 'schedule', id }))
      ),
    ]
  }

  /**
   * Resumes the failed or interrupted rolling pool update of the pool: same run, the hosts with remaining work are
   * handled, and a host a previous attempt finished is updated and rebooted again if patches were released since.
   * Then the VMs go back to the host they were on before the first attempt. The settings the previous
   * attempts left disabled (HA, auto power on, backup schedules, WLB, load balancer) stay disabled until the end of
   * the run, then are restored.
   *
   * @param {Function} $defer - Injected by the `defer` decorator
   * @param {object} pool - XO pool object
   * @param {object} [opts]
   * @param {boolean} [opts.bypassBackupCheck] - Skip the backup guard, the bypass is logged. Not taken from the
   *   previous attempts: asked again on each resume
   * @param {boolean} [opts.acceptOperatorChanges] - Take what an operator changed since the run as the new baseline,
   *   as for a new run: a setting enabled again is disabled while the run goes on and enabled again at its end, HA
   *   whose heartbeat SR is gone stays disabled, the hosts and VMs which no longer exist are forgotten. The accepted
   *   changes are logged and listed in the task
   * @param {boolean} [opts.automatic] - Started by xo-server after a restart, not by the operator
   * @param {Task} [opts.parentTask] - Run as a subtask of this task instead of as a new root task
   * @throws {Error} `forbiddenOperation` if a backup runs or may run on the pool, or a rolling pool update or reboot
   *   runs on the pool
   * @throws {Error} `noSuchObject` if the pool has no recovery record
   * @throws {Error} `incorrectState` (property `status`) if the run is neither failed, interrupted nor awaiting acceptance
   * @throws {Error} `incorrectState` (property `operatorChanges`) if an operator changed a setting the run left
   *   changed, or removed a host, VM or backup schedule of the run, and `acceptOperatorChanges` is not set: the run
   *   then awaits acceptance, and a failed task with its trace lists the changes
   */
  async resumeRollingPoolUpdate(
    $defer,
    pool,
    { acceptOperatorChanges = false, automatic = false, bypassBackupCheck = false, parentTask } = {}
  ) {
    const app = this._app
    const poolId = pool.id
    await app.checkFeatureAuthorization('ROLLING_POOL_UPDATE')
    await app.backupGuard(poolId, { bypassBackupCheck, operation: 'resumeRollingPoolUpdate' })
    const [schedules, jobs] = await Promise.all([app.getAllSchedules(), app.getAllJobs('backup')])

    $defer(acquireRpuGuard(poolId, 'resumeRollingPoolUpdate'))

    let resumed
    try {
      resumed = await app.resumeRpuRecoveryRun(pool, schedules, { acceptOperatorChanges, automatic })
    } catch (error) {
      if (incorrectState.is(error, { property: 'operatorChanges' })) {
        // the caller needs this error to offer the acknowledgement
        await this._reportBlockedRpuResume(pool, error, parentTask).catch(reportError =>
          log.warn('could not report a blocked rolling pool update resume', { error: reportError, poolId })
        )
      }
      throw error
    }
    const { recorder, options, resume, acceptedOperatorChanges } = resumed
    if (acceptedOperatorChanges.length > 0) {
      log.warn('rolling pool update resumed over operator changes, they are accepted', {
        poolId,
        operatorChanges: acceptedOperatorChanges,
      })
    }
    return this._runRollingPoolUpdate($defer, pool, {
      acceptedOperatorChanges,
      jobs,
      // a resume is the explicit acceptance of the state its run left. Nobody
      // accepts it in an automatic one: only a run which started on a host,
      // the master being the first, may have left the pool half updated itself
      options: {
        ...options,
        acceptCurrentStateAsBaseline: !automatic || resume.hostsStarted || options.acceptCurrentStateAsBaseline,
      },
      parentTask,
      recorder,
      resume,
      schedules,
    })
  }

  // a resume refused over operator changes leaves what an attempt leaves: a
  // failed task with its trace, and a log listing the changes
  async _reportBlockedRpuResume(pool, error, parentTask) {
    const app = this._app
    const poolId = pool.id
    const operatorChanges = error.data.actual
    log.warn('rolling pool update resume blocked by operator changes', { poolId, operatorChanges })
    const trace = openRpuTrace({ dir: getRpuTracesConfig(app).dir, kind: 'rpu', poolId })
    try {
      const properties = {
        name: 'Rolling pool update',
        objectId: poolId,
        poolId,
        poolName: pool.name_label,
        type: 'pool.rolling_update',
        operatorChanges,
        ...(trace !== undefined && { traceFile: trace.traceFile }),
      }
      const task = parentTask === undefined ? app.tasks.create(properties) : new Task({ properties })
      trace?.attach(task)
      await task
        .run(() => {
          throw error
        })
        .catch(() => {})
    } finally {
      trace?.stop()
    }
  }

  // the part of a run shared by a rolling pool update and its resumes, once the
  // recovery record is ready
  async _runRollingPoolUpdate(
    $defer,
    pool,
    { acceptedOperatorChanges = [], jobs, options, parentTask, recorder, resume = noRpuResume, schedules }
  ) {
    const app = this._app
    const poolId = pool.id
    const { acceptCurrentStateAsBaseline, rebootVm, shutdownPinnedVms } = options
    // the settings the previous attempts of the run disabled: they stay
    // disabled until the end of this one
    const { changedByRun } = resume

    // a failure before the first host was handled leaves nothing to recover
    // once the restorations deferred below (schedules, load balancer, WLB)
    // have run: registered before them, this runs after them
    $defer.onFailure(() => recorder.dropIfNothingToRecover())
    // a successful run needs no recovery: the record must be gone, unless a
    // setting could not be restored or some VMs could not be migrated back,
    // then it stays failed with what is left to restore, or VMs were stopped
    // or deleted during the run, then it stays succeeded for Finalize. If the
    // delete fails, the recorder has stamped the record `succeeded` so the run
    // is not reported as interrupted at the next restart; a stale record must
    // not fail an RPU that succeeded: log it
    $defer.onSuccess(async () => {
      try {
        await recorder.complete()
      } catch (error) {
        log.warn('failed to delete the recovery record after a successful rolling pool update', { error, poolId })
      }
    })

    // every failure from here on is persisted before the caller sees it: the
    // pool state starts changing below (schedules, load balancer, WLB)
    try {
      recorder.markRunning()

      this._restoreRpuSchedules($defer, recorder, changedByRun.schedules ?? [], schedules)

      // Disable schedules
      const schedulesToDisable = listRpuSchedulesToDisable(app, poolId, jobs, schedules)
      // recorded one by one, so the record holds no schedule this run did not
      // disable, and restored even if disabling it fails after the change
      for (const schedule of schedulesToDisable) {
        await recorder.settingChangedByRun('schedules', [schedule.id])
        $defer(() =>
          restoreRpuSetting(
            recorder,
            'schedules',
            () => app.updateSchedule({ ...schedule, enabled: true }),
            schedule.id
          )
        )
        await app.updateSchedule({ ...schedule, enabled: false })
      }

      // Disable load balancer
      await this._suspendRpuLoadBalancer($defer, pool, recorder, changedByRun.loadBalancer)

      const xapi = this.getXapi(pool)
      const wlbEnabled = await xapi.getField('pool', pool._xapiRef, 'wlb_enabled')
      // registered before disabling it, which may fail after the change
      if (wlbEnabled || changedByRun.wlb) {
        $defer(() => this._restoreRpuWlb(xapi, pool, recorder))
      }
      if (wlbEnabled) {
        await recorder.settingChangedByRun('wlb')
        await xapi.call('pool.set_wlb_enabled', pool._xapiRef, false)
      }

      const trace = openRpuTrace({ dir: getRpuTracesConfig(app).dir, kind: 'rpu', poolId })
      $defer(() => trace?.stop())
      if (trace !== undefined) {
        log.info(`rolling pool update of pool ${poolId}: trace in ${trace.traceFile}`)
      }

      const properties = {
        name: 'Rolling pool update',
        objectId: poolId,
        poolId,
        poolName: pool.name_label,
        progress: 0,
        type: 'pool.rolling_update',
        ...(recorder.runId !== undefined && { runId: recorder.runId, attempt: recorder.attempt }),
        ...(trace !== undefined && { traceFile: trace.traceFile }),
        ...(acceptedOperatorChanges.length > 0 && { acceptedOperatorChanges }),
      }
      const task = parentTask === undefined ? app.tasks.create(properties) : new Task({ properties })
      trace?.attach(task)
      recorder.setTaskId(task.id)
      await task.run(async () =>
        this.getXapi(pool).rollingPoolUpdate(task, {
          // no API context in the automatic resume after a restart
          xsCredentials: app.apiContext?.user.preferences.xsCredentials,
          acceptCurrentStateAsBaseline,
          rebootVm,
          shutdownPinnedVms,
          recorder,
          resume,
        })
      )
    } catch (error) {
      await recorder.fail(error)
      throw error
    }
  }
}

decorateClass(XenServers, {
  _getRpuLoadBalancerSuspension: [
    deduped,
    function () {
      return [this]
    },
  ],
  resumeRollingPoolUpdate: defer,
  rollingPoolUpdate: defer,
})
