import { escapeLiteral } from 'pg'
import { eventsFrom, getValidRefCounts, recordEventsForClass, ReferenceStore } from './db_history.mjs'
import { executeSerialized } from './sql.mjs'
import { UUID_TYPE, VARCHAR_255 } from './types.mjs'
import { NULL_REF } from './xapi.mjs'

function groupByEntries(obj, keySelector) {
  return Object.entries(Object.groupBy(obj, keySelector))
}

/**
 * if we receive both an add and a mod event in the same batch, coalesce
 * @param events
 * @return {*[]}
 */
function coalesceAddModEvents(events) {
  const coalescedEvents = []
  const addIndexesByClassAndRef = new Map()

  for (const event of events) {
    let addIndexesByRef = addIndexesByClassAndRef.get(event.class)
    const addIndex = addIndexesByRef?.get(event.ref)
    if (event.operation === 'add') {
      coalescedEvents.push({ ...event })
      if (addIndexesByRef === undefined) {
        addIndexesByRef = new Map()
        addIndexesByClassAndRef.set(event.class, addIndexesByRef)
      }
      addIndexesByRef.set(event.ref, coalescedEvents.length - 1)
    } else if (event.operation === 'mod' && addIndex !== undefined) {
      coalescedEvents[addIndex] = { ...coalescedEvents[addIndex], snapshot: event.snapshot }
    } else {
      coalescedEvents.push({ ...event })
      if (event.operation === 'del') addIndexesByRef?.delete(event.ref)
    }
  }
  return coalescedEvents
}

export class EventStore {
  /** @type {{[name:string]: XapiDBClass}} */
  classesDict

  constructor(
    classesDict,
    { eventTableName, historyTableName, ref2UuidTableName },
    refLifetimeRef,
    viewNames,
    refStore = new ReferenceStore(ref2UuidTableName, refLifetimeRef)
  ) {
    this.classesDict = classesDict
    this.eventTableName = eventTableName
    this.historyTableName = historyTableName
    this.ref2UuidTableName = ref2UuidTableName
    // this is the pool reference, as long as it stays constant, we assume that all the other references stay alive
    // if it changes, we'll have to ask again all the references from XAPI
    this.refLifetimeRef = refLifetimeRef
    this.viewNames = viewNames
    this.refStore = refStore
  }

  /**
   * @typedef FromEvent
   * @property {string} id
   * @property {string} timestamp
   * @property {string} class
   * @property {string} ref
   * @property {string} operation
   * @property {{uuid}|undefined} snapshot
   */

  /**
   xapi -> DB
   The events classes are supposed to be in the correct case.
   * @param {Client} dbClient
   * @param {{token, events:[FromEvent], valid_ref_counts}} eventBatch
   * @param {string} sessionId
   * @param {{expectedToken: string | null}} [brokenHistory] if XAPI returned EVENT_LOST, signals that the batch we got
   * is from the empty token, and that we are missing a piece of history. The `expectedToken` content serves as a serialization check.
   * @return {Promise<Set<string>>} a set of the references we couldn't resolve
   */
  async ingestEvents(dbClient, eventBatch, sessionId, brokenHistory) {
    const refStore = this.refStore
    const currentToken = eventBatch.token
    // some classes are ignored because of API filtering
    const events = coalesceAddModEvents(eventBatch.events.filter(event => event.class in this.classesDict))
    const survivingEvents = events.filter(e => e.operation === 'add' || e.operation === 'mod')
    const newRefs2Uuid = survivingEvents.map(e => [e.ref, e.snapshot.uuid])
    const survivingEventsByClass = Object.groupBy(survivingEvents, e => e.class)
    /** a dict of class-> records for added or modified records, both cases will be handled by MERGE. */
    const survivingObjectsByClass = Object.fromEntries(
      Object.entries(survivingEventsByClass).map(([cl, evts]) => [cl, evts.map(e => e.snapshot)])
    )
    const survivingUuids = newRefs2Uuid.map(([_ref, uuid]) => uuid)
    const preparedNonRefByClass = {}
    const linkedReferences = new Set()
    for (const [className, records] of Object.entries(survivingObjectsByClass)) {
      this.classesDict[className].collectRefsFromRecords(records, linkedReferences)
      const prepared = this.classesDict[className].prepareNonRefRecords(records)
      if (prepared) preparedNonRefByClass[className] = prepared
    }
    const eventContent = JSON.stringify({ ...eventBatch, events: [] })
    const notifData = JSON.stringify({ token: currentToken, sessionId, poolRef: this.refLifetimeRef })
    // can't call NOTIFY with a bound string
    const notification = `SELECT pg_notify('event', ${escapeLiteral(notifData)});`
    const attemptEvents = events.map(event => ({
      ...event,
      ...(event.snapshot === undefined ? {} : { snapshot: { ...event.snapshot } }),
    }))
    const { unknownRef, attemptRefStore, ignored } = await executeSerialized(dbClient, async () => {
      await dbClient.query('SET LOCAL synchronous_commit = off;')
      const attemptRefStore = refStore.createOverlay()
      if (brokenHistory) {
        if ((await this.getLastToken(dbClient)) !== brokenHistory.expectedToken) {
          // the DB has moved after the token used in event.from()
          return { ignored: true }
        }
        await this._convertAddToModBrokenHistory(dbClient, survivingUuids, attemptEvents)
      }
      for (const { sql, bind } of Object.values(preparedNonRefByClass)) {
        if (sql !== undefined) await dbClient.query(sql, bind)
      }
      await attemptRefStore.bulkRecordUuid(newRefs2Uuid, dbClient)
      const resolvedRefs = await attemptRefStore.bulkSearchUuid(linkedReferences, dbClient)
      const unknownRef = new Set()
      const ref2uuid = ref => {
        if (!resolvedRefs.has(ref)) unknownRef.add(ref)
        return resolvedRefs.get(ref)
      }
      for (const [className, records] of Object.entries(survivingObjectsByClass)) {
        await this.classesDict[className].persistRefRecordsToDB(dbClient, records, ref2uuid)
      }
      const preparedDel = await this._prepareDelEvents(dbClient, attemptEvents, attemptRefStore)
      const { events: filteredEvents, delEvents } = preparedDel
      if (brokenHistory) {
        const thisBatchUuid = survivingUuids.concat(preparedDel.delEventsUuids)
        const newDelEvents = await this._createDelEventForUnknownObjectBrokenHistory(dbClient, thisBatchUuid)
        delEvents.push(...newDelEvents)
        filteredEvents.push(...newDelEvents)
      }
      // record event history before deleting the corresponding objects
      await dbClient.query(
        `INSERT INTO ${this.eventTableName} (token, content)
                            VALUES ($1, $2) ON CONFLICT (token) DO NOTHING`,
        [currentToken, eventContent]
      )
      for (const [className, evts] of groupByEntries(filteredEvents, e => e.class)) {
        await recordEventsForClass(dbClient, evts, className, this.historyTableName, currentToken)
      }
      for (const event of delEvents) {
        if (event.snapshot?.uuid) {
          // let's hope all the "delete cascade" are well configured.
          await dbClient.query(`DELETE FROM ${this.classesDict[event.class].getTableNameEsc()} WHERE uuid = $1`, [
            event.snapshot.uuid,
          ])
        }
      }
      await dbClient.query(notification)
      return { unknownRef, attemptRefStore }
    })
    if (!ignored) attemptRefStore.mergeCache()
    return unknownRef ?? new Set()
  }

  /** Convert `add` operations to `mod` for all objects that have been deleted then re-created during the lost
   * history.
   * @param dbClient
   * @param {string[]} survivingUuids list of the UUID that will survive this event (add and mod).
   * @param attemptEvents records from all the events in this DB transaction attempt
   * @return {Promise<void>}
   * @private
   */
  async _convertAddToModBrokenHistory(dbClient, survivingUuids, attemptEvents) {
    const existingSnapshotRows = await dbClient.query(
      `SELECT uuid FROM ${this.historyTableName} WHERE uuid = ANY ($1::${UUID_TYPE}[]) AND last_operation <> 'del'`,
      [survivingUuids]
    )
    const existingSnapshotUuids = new Set(existingSnapshotRows.rows.map(row => row.uuid))
    for (const event of attemptEvents) {
      if (event.operation === 'add' && existingSnapshotUuids.has(event.snapshot?.uuid)) {
        event.operation = 'mod'
      }
    }
  }

  /** Create a `del` event for all the objects that we have in DB but whose uuid is not in the current event batch.
   * @param dbClient
   * @param {string[]} knownFutureUuids list of the UUID whose future we know.
   * @return {Promise<*[]>} an array of `del` event
   * @private
   */
  async _createDelEventForUnknownObjectBrokenHistory(dbClient, knownFutureUuids) {
    const missingRows = await dbClient.query(
      `SELECT uuid, class FROM ${this.historyTableName} WHERE class = ANY ($1::${VARCHAR_255}[]) AND last_operation <> 'del' 
                                AND NOT (uuid = ANY ($2::${UUID_TYPE}[]))`,
      [Object.keys(this.classesDict), knownFutureUuids]
    )
    const delEvents = []
    for (const [className, rows] of groupByEntries(missingRows.rows, row => row.class)) {
      delEvents.push(...rows.map(({ uuid }) => ({ class: className, operation: 'del', snapshot: { uuid } })))
    }
    return delEvents
  }

  /**
   * remove orphaned deletion events, and record the uuid of the kept ones.
   * @param dbClient
   * @param events
   * @param {ReferenceStore} refStore
   * @returns {Promise<{events, delEventsUuids: [string], delEvents: *}>}
   */
  async _prepareDelEvents(dbClient, events, refStore) {
    /* event= {
          id: '31790213',
          timestamp: '0.0',
          class: 'task',
          operation: 'del',
          ref: 'OpaqueRef:18d174b9-3ce5-4b91-92c5-1906fdc1294b'
          snapshot: {uuid: ...} // we're adding it
        } */
    let delEvents = events.filter(e => e.operation === 'del')
    // we need to get the uuid for the deleted objects, other events have it in the snapshot
    const delEventRefs = delEvents.map(e => e.ref)
    const delEventUuidMap = await refStore.bulkSearchUuid(delEventRefs, dbClient)
    const delEventsUuids = [...delEventUuidMap.values()]
    // if we received a delete event for an entity we don't have in DB, we just ignore it
    const lostDeletionEventIds = new Set()
    for (const event of delEvents) {
      if (delEventUuidMap.has(event.ref)) {
        // create a fake snapshot
        event.snapshot = { uuid: delEventUuidMap.get(event.ref) }
      } else {
        lostDeletionEventIds.add(event.id)
      }
    }
    delEvents = delEvents.filter(e => !lostDeletionEventIds.has(e.id))
    events = events.filter(e => !lostDeletionEventIds.has(e.id))
    return { events, delEvents, delEventsUuids }
  }

  async getViewRecordsForClass(dbClient, viewName, uuids) {
    let where = ''
    let bind = []
    if (uuids !== null) {
      where = `WHERE uuid = ANY ($1)`
      bind = [uuids]
    }
    return (await dbClient.query(`SELECT * FROM ${viewName} ${where}`, bind)).rows
  }

  /**
   *
   * @param dbClient
   * @param token
   * @param xapiClass
   * @param historyTableName
   * @param viewName
   * @returns {Promise<{class: any, add: *[], mod: *[], del: string[]}>}
   */
  async eventsForClass(dbClient, token, xapiClass, historyTableName, viewName) {
    const res = await eventsFrom(dbClient, historyTableName, xapiClass.name, token)
    const snapshotUuids = res.add.concat(res.mod)
    const addSet = new Set(res.add)
    const modSet = new Set(res.mod)
    const result = { class: xapiClass, add: [], mod: [], del: res.del }
    if (snapshotUuids.length) {
      for (const record of await this.getViewRecordsForClass(dbClient, viewName, snapshotUuids)) {
        if (addSet.has(record.uuid)) {
          result.add.push(record)
        }
        if (modSet.has(record.uuid)) {
          result.mod.push(record)
        }
      }
    }
    return result
  }

  /**
   DB->XAPI
   @return {Promise<{events:FromEvent[], token:string, valid_ref_counts:Object<string, int>}>}
   */
  async eventsFrom(dbClient, token) {
    const valid_ref_counts = {}
    const lastToken = await this.getLastToken(dbClient)
    const changesPerClass = []
    for (const clsName of Object.keys(this.classesDict)) {
      const cls = this.classesDict[clsName]
      const clsHistoryTableName = this.historyTableName
      const clsView = this.viewNames.get(clsName)
      const changes = await this.eventsForClass(dbClient, token, cls, clsHistoryTableName, clsView)
      changesPerClass.push({
        class: cls,
        addRecords: changes.add,
        modRecords: changes.mod,
        records: changes.add.concat(changes.mod),
        delUuids: changes.del,
      })
      valid_ref_counts[clsName] = await getValidRefCounts(dbClient, clsName, clsHistoryTableName)
    }
    const uuidToSearch = []
    for (const batch of changesPerClass) {
      uuidToSearch.push(...batch.delUuids)
      uuidToSearch.push(...batch.class.collectRefsFromRecords(batch.records))
      uuidToSearch.push(...batch.records.map(r => r.uuid))
    }
    const refs = await this.refStore.bulkSearchRef(dbClient, uuidToSearch)
    const addResult = []
    const modResult = []
    const delResult = []
    for (const batch of changesPerClass) {
      const del = batch.delUuids.map(uuid => refs.get(uuid))
      delResult.push(...del.map(ref => evt('del', ref, batch.class.name)))
      const converter = uuid => (uuid == null ? NULL_REF : refs.get(uuid))
      batch.class.db2XapiRecords(batch.records, converter)
      addResult.push(...recordsToEvents(batch, refs, 'add', batch.addRecords))
      modResult.push(...recordsToEvents(batch, refs, 'mod', batch.modRecords))
    }
    return { token: lastToken, events: addResult.concat(modResult).concat(delResult), valid_ref_counts }
  }

  /**
   * convert in place the uuid in the records to a reference
   * @param dbClient
   * @param batchPerClass
   * @returns {Promise<{batchPerClass, converter: (function(*): string|any)}>} batchPerClass is the input, the converter can be used to convert the record uuids themselves
   */
  async convertBatchOfViewRecords(dbClient, batchPerClass) {
    const uuidToSearch = []
    for (const [className, records] of Object.entries(batchPerClass)) {
      const cls = this.classesDict[className]
      uuidToSearch.push(...cls.collectRefsFromRecords(records))
      uuidToSearch.push(...records.map(r => r.uuid))
    }
    const refs = await this.refStore.bulkSearchRef(dbClient, uuidToSearch)
    const converter = uuid => (uuid == null ? NULL_REF : refs.get(uuid))
    for (const [className, records] of Object.entries(batchPerClass)) {
      const cls = this.classesDict[className]
      cls.db2XapiRecords(records, converter)
    }
    return { batchPerClass, converter }
  }

  async get_all_records(dbClient, className) {
    const cls = this.classesDict[className]
    const records = await this.getViewRecordsForClass(dbClient, cls.viewNameEsc, null)
    const { converter } = await this.convertBatchOfViewRecords(dbClient, { [className]: records })
    return Object.fromEntries(records.map(rec => [converter(rec.uuid), rec]))
  }

  /**
   * @param dbClient
   * @return {Promise<null|string>} null if db is empty
   */
  async getLastToken(dbClient) {
    const lastTokenRows = await dbClient.query(`SELECT max(token) AS token FROM ${this.eventTableName}`)
    return lastTokenRows.rows.length === 0 ? null : lastTokenRows.rows[0].token
  }
}

function evt(operation, ref, clz) {
  return { id: '0', timestamp: '0.0', class: clz, operation, ref }
}

/**
 * @param {{class: {name: string}}} batch
 * @param {Map<string, string | undefined>} refs
 * @param {'add' | 'mod'} operation
 * @param records
 * @returns {{id: string, timestamp: string, class: string, operation: 'add' | 'mod', ref: string | undefined, snapshot: {uuid: string}}[]}
 */
function recordsToEvents(batch, refs, operation, records) {
  return records.map(snapshot => {
    return { ...evt(operation, refs.get(snapshot.uuid), batch.class.name), snapshot }
  })
}

/**
 * Xapi's event.from() returns the classes in lower case, fixing it now.
 * The inner function returns a copy of the fixed object to avoid upsetting XO.
 * @param classesDict
 */
export function createClassNameFixer(classesDict) {
  const lowercase2XapiCase = Object.fromEntries(Object.entries(classesDict).map(([k, _v]) => [k.toLowerCase(), k]))
  return eventBatch => {
    const copiedEvents = []
    for (const e of eventBatch.events) {
      const newEvent = { ...e, class: lowercase2XapiCase[e.class] }
      copiedEvents.push(newEvent)
    }
    const entries = Object.entries(eventBatch.valid_ref_counts).map(([k, v]) => {
      if (lowercase2XapiCase[k] === undefined) {
        return undefined
      }
      return [lowercase2XapiCase[k], v]
    })
    const newValidCounts = Object.fromEntries(entries.filter(e => e !== undefined))
    return { ...eventBatch, events: copiedEvents, valid_ref_counts: newValidCounts }
  }
}
