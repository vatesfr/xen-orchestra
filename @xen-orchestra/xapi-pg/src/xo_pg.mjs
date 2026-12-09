import assert from 'node:assert'
import { createLogger } from '@xen-orchestra/log'
import { Pool } from 'pg'
import { getDbObjectsForSchemas, getSchemaPrefixes, loadXapiDefinition } from './conmon_configuration.mjs'
import { createClassNameFixer, EventStore } from './event_store.mjs'
import { ensureSchemasExistsWithoutConflict, withClient } from './sql.mjs'
import { ALL_LIFE_CYCLE_STATES } from './xapi.mjs'

const { info, warn } = createLogger('xo-pg')

/**
 * @typedef {object} PgTransportOptions
 * @property {boolean} [pgDropSchemaTables] Drop existing schema tables when preparing a pool.
 * @property {number} [pgEventFromTimeout] Timeout in seconds for event.from() when running the worker.
 * @property {boolean} [pgReadRpcFromDB] Intercept the RPC call and answer from the DB if possible
 */

function getNonSessionMethods(classDict) {
  const result = new Set()
  for (const c of Object.values(classDict)) {
    const messages = c.messages.filter(m => m.params.length === 0 || m.params[0].type !== 'session ref')
    for (const m of messages) {
      result.add(c.name + '.' + m.name)
    }
  }
  return result
}

/**
 * confusing params
 * @param poolUuid XAPI host pool UUID
 * @param poolRef XAPI host pool reference
 * @param dbPool DB connection pool
 * @param classDict
 * @param {PgTransportOptions} [options]
 */
export async function prepareForPool(poolUuid, poolRef, dbPool, classDict, options = {}) {
  return await withClient(dbPool, async dbClient => {
    const schemas = await ensureSchemasExistsWithoutConflict(
      dbClient,
      poolUuid,
      getSchemaPrefixes(),
      options.pgDropSchemaTables
    )
    const dbObjects = await getDbObjectsForSchemas(schemas, classDict)
    for (const statement of dbObjects.getAllTheDDL()) {
      await dbClient.query(statement)
    }
    const classNameFixer = createClassNameFixer(dbObjects.CLASSES_DICT)
    const eventStore = new EventStore(dbObjects.XAPIDBCLASSES, dbObjects.EVENT_MODELS, poolRef, dbObjects.VIEW_NAMES)
    return { classNameFixer, eventStore, dbObjects }
  })
}

export async function refillDBEvents(dbPool, eventStore, classNameFixer, getBatch, getSessionId, timeout) {
  // using separate db client for each action because event.from might be blocking
  const lastTokenFromDB = await withClient(dbPool, async dbClient => await eventStore.getLastToken(dbClient))
  info('refilling event store... ', { token: lastTokenFromDB, timeout })
  const token = lastTokenFromDB || ''
  let batch, brokenHistory
  try {
    batch = await getBatch(token)
  } catch (error) {
    if (token === '' || error?.code !== 'EVENTS_LOST') {
      throw error
    }
    info('event history was lost (DB token too old); refilling from empty token', { token, timeout })
    batch = await getBatch('')
    brokenHistory = { expectedToken: lastTokenFromDB }
  }
  const fixedNames = classNameFixer(batch)
  await withClient(dbPool, async dbClient => {
    info('ingesting', { changeCount: fixedNames.events.length })
    await eventStore.ingestEvents(dbClient, fixedNames, getSessionId(), brokenHistory)
    info('refill done', { token: fixedNames.token, changeCount: fixedNames.events.length })
  })
  return fixedNames
}

/**
 * Wraps a xen API transport and save the entities in a Postgres DB on the fly.
 * The Db connection is tested upon creation.
 * @param {string} pgUrl Postgres connection string, this function will create its own schemas and tables in it.
 * @param {(function({dispatcher: *, url: *}): function(*, *?): Promise<*|undefined>)|*} createRealTransport
 * @param {PgTransportOptions} [options]
 * @return {[function(*): function(*, *): Promise<*>, function(): Promise<void>]}
 */
export async function createPgTransport(pgUrl, createRealTransport, options = {}) {
  const dbPool = new Pool({ connectionString: pgUrl, pipeline: true })
  let teardownPromise
  const teardown = () => {
    teardownPromise ??= new Promise(resolve => resolve(dbPool.end())).catch(error =>
      // there is no good way to handle a closing error, swallowing it
      warn('failed to close PostgreSQL pool', { error })
    )
    return teardownPromise
  }
  try {
    await withClient(dbPool, async dbClient => {
      await dbClient.query("SELECT 'checking connection'")
    })
  } catch (error) {
    await teardown()
    throw error
  }
  info('created interceptor transport and connected to DB')
  const nonSessionMethods = getNonSessionMethods(await loadXapiDefinition(ALL_LIFE_CYCLE_STATES, _cls => true))
  // classes loaded from the JSON file, will be different from what we find with system.listMethods
  const createTransport = function (prm) {
    const realTransport = createRealTransport(prm)
    let eventStore = null
    let classNameFixer = null
    let sessionId = null
    /** @type {Promise<[string]>} */
    let listedMethods = null
    // classes we want to observe, xen-api discovers them with system.listMethods
    let observedClassesDict = null
    let observedClassNames = null

    /**
     * special function hijacking the first call to prepare the system
     * @return {Promise<void>}
     */
    async function ensureFirstSeverCall() {
      if (listedMethods === null) {
        info(`ensureFirstSeverCall`)
        listedMethods = realTransport('system.listMethods')
        // guessing what the xen-api package is interested in
        const set = new Set(
          (await listedMethods).filter(m => m.endsWith('.get_all_records')).map(m => m.slice(0, m.indexOf('.')))
        )
        // need to reload to apply the filter, it also filters out members of forbidden types
        observedClassesDict = await loadXapiDefinition(ALL_LIFE_CYCLE_STATES, cls => set.has(cls.name))
        observedClassNames = Array.from(set)
      }
    }
    return async (method, params) => {
      await ensureFirstSeverCall()
      if (method === 'system.listMethods') {
        info(`intercepted ${method}`)
        return await listedMethods
      }
      if (method === 'event.from' && eventStore) {
        info(`intercepted ${method}`)
        assert.ok(classNameFixer, 'classNameFixer should be set')
        if (options.pgReadRpcFromDB !== false) {
          const [sessionId, xoCovetedClasses, token, timeout] = params
          const paramClassesSet = new Set(xoCovetedClasses)
          const other = new Set(observedClassNames)
          info(`XO wants to get, but xo-pg doesn't track: `, paramClassesSet.difference(other))
          info(`xo-pg tracks but XO doesn't: `, other.difference(paramClassesSet))
          await refillDBEvents(
            dbPool,
            eventStore,
            classNameFixer,
            token => realTransport('event.from', [sessionId, observedClassNames, token, timeout]),
            () => sessionId,
            timeout
          )
          const result = await withClient(dbPool, async dbClient => await eventStore.eventsFrom(dbClient, token))
          info('computed events between', { from: params[2], to: result.token, timeout: params[3] })
          return result
        } else {
          // don't alter the original query nor respond from the DB
          const batch = await realTransport('event.from', params)
          const fixedNames = classNameFixer(batch)
          await withClient(dbPool, async dbClient => {
            await eventStore.ingestEvents(dbClient, fixedNames, sessionId)
            info('refill done', { token: fixedNames.token, changeCount: fixedNames.events.length })
          })
          return batch
        }
      }
      const result = await realTransport(method, params)
      info(`forwarded ${method}`)
      if (sessionId === null) {
        if (method === 'session.login_with_password') {
          sessionId = result
        } else if (!nonSessionMethods.has(method)) {
          sessionId = params[0]
        }
        if (sessionId !== null) {
          info(`got session ID from ${method}`)
        }
      }
      if (method === 'pool.get_all_records') {
        if (eventStore === null && classNameFixer === null && Object.keys(result).length) {
          const [firstPoolRef, firstPoolRecord] = Object.entries(result)[0]
          ;({ classNameFixer, eventStore } = await prepareForPool(
            firstPoolRecord.uuid,
            firstPoolRef,
            dbPool,
            observedClassesDict,
            options
          ))
          info(`observedClassNames ${observedClassNames}`)
          await refillDBEvents(
            dbPool,
            eventStore,
            classNameFixer,
            token => realTransport('event.from', [params[0], observedClassNames, token, 0]),
            () => params[0],
            0
          )
        }
      }
      return result
    }
  }
  return [createTransport, teardown]
}
