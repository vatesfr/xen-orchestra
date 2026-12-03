import * as assert from 'node:assert'
import { test, suite } from 'node:test'
import { createClassNameFixer, EventBatch, EventStore } from '../src/event_store.mjs'
import { ReferenceStore } from '../src/db_history.mjs'
import { NULL_REF } from '../src/xapi.mjs'

const tableNames = {
  eventTableName: 'events',
  historyTableName: 'history',
  ref2UuidTableName: 'ref_uuid',
}

function makeIngestFixture({
  onQuery = () => ({ rowCount: 0, rows: [] }),
  prepareNonRefRecords = () => ({ references: [] }),
  collectRefsFromRecords = (_, collector) => collector || new Set(),
  persistRefRecordsToDB = async () => {},
  refStore = {
    bulkRecordUuid: async () => {},
    bulkSearchUuid: async () => new Map(),
    clearCache: () => {},
  },
} = {}) {
  const queries = []
  const actions = []
  const referenceStoreOverlays = []
  const referenceCacheMerges = []
  const createOverlay = refStore.createOverlay?.bind(refStore)
  refStore.createOverlay = () => {
    const overlay = createOverlay?.() ?? {
      bulkRecordUuid: (...args) => refStore.bulkRecordUuid(...args),
      bulkSearchUuid: (...args) => refStore.bulkSearchUuid(...args),
      mergeCache: () => {},
    }
    const mergeCache = overlay.mergeCache.bind(overlay)
    overlay.mergeCache = () => {
      referenceCacheMerges.push(overlay)
      mergeCache()
    }
    referenceStoreOverlays.push(overlay)
    return overlay
  }
  const dbClient = {
    query: async (sql, params) => {
      queries.push({ sql, params })
      actions.push(sql)
      return onQuery(sql, params, queries)
    },
  }
  const classesDict = {
    VM: {
      getTableNameEsc: () => '"VM"',
      prepareNonRefRecords: records => {
        actions.push('prepare non-reference records')
        return prepareNonRefRecords(records)
      },
      collectRefsFromRecords,
      persistRefRecordsToDB,
    },
  }
  const eventStore = new EventStore(classesDict, tableNames, 'pool-ref', new Map(), refStore)
  return { dbClient, eventStore, queries, refStore, actions, referenceStoreOverlays, referenceCacheMerges }
}

function serializationError() {
  return Object.assign(new Error('serialization failure'), { code: '40001' })
}

function queryCount(queries, sql) {
  return queries.filter(query => query.sql === sql).length
}

void suite('EventBatch', function () {
  void test('iterates by operation and class without changing event order', function () {
    const batch = new EventBatch([
      { class: 'VM', operation: 'add', id: 'add-vm' },
      { class: 'VBD', operation: 'add', id: 'add-vbd' },
      { class: 'VM', operation: 'del', id: 'del-vm' },
      { class: 'VM', operation: 'mod', id: 'mod-vm' },
    ])

    assert.deepStrictEqual(
      [...batch.byOperation('add')].map(event => event.id),
      ['add-vm', 'add-vbd']
    )
    assert.deepStrictEqual(
      [...batch.byOperations('add', 'mod')].map(event => event.id),
      ['add-vm', 'add-vbd', 'mod-vm']
    )
    assert.deepStrictEqual(
      [...batch.byClassAndOperation('VM', 'add')].map(event => event.id),
      ['add-vm']
    )
    assert.deepStrictEqual([...batch.byClassAndOperation('VBD', 'del')], [])
    assert.deepStrictEqual(
      [...batch.byClass()].map(([className, events]) => [className, events.map(event => event.id)]),
      [
        ['VM', ['add-vm', 'del-vm', 'mod-vm']],
        ['VBD', ['add-vbd']],
      ]
    )
  })

  void test('accessors reflect event mutations and appended events', function () {
    const event = { class: 'VM', operation: 'add', id: 'event-1' }
    const batch = new EventBatch([event])
    event.operation = 'mod'
    batch.append([{ class: 'VM', operation: 'add', id: 'event-2' }])

    assert.deepStrictEqual(
      [...batch.byOperation('add')].map(event => event.id),
      ['event-2']
    )
    assert.deepStrictEqual(
      [...batch.byClassAndOperation('VM', 'mod')].map(event => event.id),
      ['event-1']
    )
    assert.strictEqual([...batch.byClass()].length, 1)
  })

  void test('clones events and top-level snapshots while preserving optional snapshots', function () {
    const nestedSnapshot = { value: 'shared' }
    const batch = new EventBatch([
      { class: 'VM', operation: 'add', id: 'with-snapshot', snapshot: { uuid: 'uuid-1', nestedSnapshot } },
      { class: 'VM', operation: 'del', id: 'without-snapshot' },
      { class: 'VM', operation: 'del', id: 'undefined-snapshot', snapshot: undefined },
    ])

    const clone = batch.clone()

    assert.deepStrictEqual([...clone], [...batch])
    assert.notStrictEqual(clone.events, batch.events)
    for (let index = 0; index < batch.events.length; index++) {
      assert.notStrictEqual(clone.events[index], batch.events[index])
    }

    assert.strictEqual(clone.events[0].snapshot.nestedSnapshot, nestedSnapshot)
    assert.strictEqual(Object.hasOwn(clone.events[1], 'snapshot'), false)
    assert.strictEqual(Object.hasOwn(clone.events[2], 'snapshot'), true)
    assert.strictEqual(clone.events[2].snapshot, undefined)
  })

  void test('supports an empty batch', function () {
    const batch = new EventBatch()

    assert.deepStrictEqual([...batch], [])
    assert.deepStrictEqual([...batch.coalesceAddMod()], [])
    assert.deepStrictEqual([...batch.byOperation('add')], [])
    assert.deepStrictEqual([...batch.byOperations('add', 'mod')], [])
    assert.deepStrictEqual([...batch.byClassAndOperation('VM', 'add')], [])
    assert.deepStrictEqual([...batch.byClass()], [])
    assert.deepStrictEqual(batch.getUpsertData(), { refs2Uuid: [], uuids: [], snapshotsByClass: [] })
  })

  void test('derives upsert references and class snapshots in event order', function () {
    const vmSnapshot = { uuid: 'uuid-vm' }
    const vbdSnapshot = { uuid: 'uuid-vbd' }
    const vmModSnapshot = { uuid: 'uuid-vm-mod' }
    const batch = new EventBatch([
      { class: 'VM', operation: 'add', ref: 'ref-shared', snapshot: vmSnapshot },
      { class: 'VBD', operation: 'mod', ref: 'ref-shared', snapshot: vbdSnapshot },
      { class: 'VM', operation: 'del', ref: 'ref-deleted' },
      { class: 'VM', operation: 'mod', ref: 'ref-shared', snapshot: vmModSnapshot },
    ])

    const upsertData = batch.getUpsertData({ VM: 'VM', VBD: 'VBD' })
    assert.deepStrictEqual(upsertData.refs2Uuid, [
      ['ref-shared', 'uuid-vm'],
      ['ref-shared', 'uuid-vbd'],
      ['ref-shared', 'uuid-vm-mod'],
    ])
    assert.deepStrictEqual(upsertData.uuids, ['uuid-vm', 'uuid-vbd', 'uuid-vm-mod'])
    assert.deepStrictEqual(upsertData.snapshotsByClass, [
      ['VM', [vmSnapshot, vmModSnapshot]],
      ['VBD', [vbdSnapshot]],
    ])

    vmSnapshot.uuid = 'uuid-vm-updated'
    batch.events[1].operation = 'del'
    const updatedUpsertData = batch.getUpsertData({ VM: 'VM' })
    assert.deepStrictEqual(updatedUpsertData.refs2Uuid, [
      ['ref-shared', 'uuid-vm-updated'],
      ['ref-shared', 'uuid-vm-mod'],
    ])
    assert.deepStrictEqual(updatedUpsertData.uuids, ['uuid-vm-updated', 'uuid-vm-mod'])
    assert.deepStrictEqual(updatedUpsertData.snapshotsByClass, [['VM', [vmSnapshot, vmModSnapshot]]])
  })

  void test('coalesces add and mod events by class and reference without mutating input', function () {
    const events = [
      { id: 'vm-add-a', class: 'VM', operation: 'add', ref: 'ref-a', snapshot: { uuid: 'uuid-vm-a', value: 'add' } },
      { id: 'vbd-add-a', class: 'VBD', operation: 'add', ref: 'ref-a', snapshot: { uuid: 'uuid-vbd-a', value: 'add' } },
      {
        id: 'vm-mod-a-1',
        class: 'VM',
        operation: 'mod',
        ref: 'ref-a',
        snapshot: { uuid: 'uuid-vm-a', value: 'first-mod' },
      },
      { id: 'vm-add-b', class: 'VM', operation: 'add', ref: 'ref-b', snapshot: { uuid: 'uuid-vm-b', value: 'add' } },
      { id: 'vbd-mod-a', class: 'VBD', operation: 'mod', ref: 'ref-a', snapshot: { uuid: 'uuid-vbd-a', value: 'mod' } },
      {
        id: 'vm-mod-a-2',
        class: 'VM',
        operation: 'mod',
        ref: 'ref-a',
        snapshot: { uuid: 'uuid-vm-a', value: 'last-mod' },
      },
      {
        id: 'vm-add-a-2',
        class: 'VM',
        operation: 'add',
        ref: 'ref-a',
        snapshot: { uuid: 'uuid-vm-a', value: 'second-add' },
      },
      {
        id: 'vm-mod-a-3',
        class: 'VM',
        operation: 'mod',
        ref: 'ref-a',
        snapshot: { uuid: 'uuid-vm-a', value: 'second-add-mod' },
      },
      { id: 'vm-del-b', class: 'VM', operation: 'del', ref: 'ref-b' },
      {
        id: 'vm-mod-b',
        class: 'VM',
        operation: 'mod',
        ref: 'ref-b',
        snapshot: { uuid: 'uuid-vm-b', value: 'unmatched-mod' },
      },
      {
        id: 'vm-add-b-after-delete',
        class: 'VM',
        operation: 'add',
        ref: 'ref-b',
        snapshot: { uuid: 'uuid-vm-b', value: 're-add' },
      },
      {
        id: 'vm-mod-b-after-delete',
        class: 'VM',
        operation: 'mod',
        ref: 'ref-b',
        snapshot: { uuid: 'uuid-vm-b', value: 're-add-mod' },
      },
      {
        id: 'vm-unmatched-mod',
        class: 'VM',
        operation: 'mod',
        ref: 'ref-unmatched',
        snapshot: { uuid: 'uuid-unmatched' },
      },
    ]
    const originalEvents = structuredClone(events)
    const batch = new EventBatch(events)
    const coalesced = batch.coalesceAddMod()

    assert.notStrictEqual(coalesced, batch)
    assert.notStrictEqual(coalesced.events[0], batch.events[0])
    assert.deepStrictEqual(
      [...coalesced],
      [
        { ...events[0], snapshot: { uuid: 'uuid-vm-a', value: 'last-mod' } },
        { ...events[1], snapshot: { uuid: 'uuid-vbd-a', value: 'mod' } },
        events[3],
        { ...events[6], snapshot: { uuid: 'uuid-vm-a', value: 'second-add-mod' } },
        events[8],
        events[9],
        { ...events[10], snapshot: { uuid: 'uuid-vm-b', value: 're-add-mod' } },
        events[12],
      ]
    )
    assert.deepStrictEqual(batch.events, originalEvents)
  })
})

void suite('EventStore.ingestEvents', function () {
  void test('prepares non-reference writes before the transaction and reuses them on retry', async function () {
    let commitAttempts = 0
    const refSearches = []
    let referencePersistenceAttempts = 0
    let preparationCount = 0
    const fixture = makeIngestFixture({
      onQuery: sql => {
        if (sql === 'COMMIT' && commitAttempts++ === 0) throw serializationError()
        return { rowCount: 0, rows: [] }
      },
      prepareNonRefRecords: () => {
        preparationCount++
        return { sql: 'PREPARED NON-REFERENCE INSERT', bind: [] }
      },
      collectRefsFromRecords: (_, collector) => collector.add('reference-1'),
      persistRefRecordsToDB: async (_dbClient, _records, ref2uuid) => {
        referencePersistenceAttempts++
        ref2uuid('reference-1')
      },
      refStore: {
        bulkRecordUuid: async () => {},
        bulkSearchUuid: async refs => {
          const searchedRefs = [...refs]
          refSearches.push(searchedRefs)
          return searchedRefs.length && refSearches.filter(search => search.length > 0).length === 2
            ? new Map([['reference-1', 'uuid-1']])
            : new Map()
        },
      },
    })

    const unknownRefs = await fixture.eventStore.ingestEvents(
      fixture.dbClient,
      { token: 'token-1', events: [{ class: 'VM', operation: 'add', ref: 'ref-1', snapshot: { uuid: 'uuid-1' } }] },
      'session-1'
    )

    assert.deepStrictEqual(unknownRefs, new Set())
    assert.deepStrictEqual(refSearches, [['reference-1'], ['reference-1']])
    assert.strictEqual(preparationCount, 1)
    assert.strictEqual(referencePersistenceAttempts, 2)
    assert.strictEqual(fixture.actions[0], 'prepare non-reference records')
    assert.strictEqual(fixture.actions[1], 'BEGIN ISOLATION LEVEL SERIALIZABLE READ WRITE DEFERRABLE')
    assert.strictEqual(queryCount(fixture.queries, 'PREPARED NON-REFERENCE INSERT'), 2)
    assert.strictEqual(fixture.referenceStoreOverlays.length, 2)
    assert.notStrictEqual(fixture.referenceStoreOverlays[0], fixture.referenceStoreOverlays[1])
    assert.deepStrictEqual(fixture.referenceCacheMerges, [fixture.referenceStoreOverlays[1]])
    assert.strictEqual(queryCount(fixture.queries, 'BEGIN ISOLATION LEVEL SERIALIZABLE READ WRITE DEFERRABLE'), 2)
    assert.strictEqual(queryCount(fixture.queries, 'ROLLBACK'), 1)
    assert.strictEqual(queryCount(fixture.queries, 'COMMIT'), 2)
  })

  void test('resolves linked and deleted references in one bulk search', async function () {
    const refSearches = []
    const fixture = makeIngestFixture({
      collectRefsFromRecords: (_, collector) => {
        collector.add('shared-ref')
        collector.add('missing-linked-ref')
        return collector
      },
      refStore: {
        bulkRecordUuid: async () => {},
        bulkSearchUuid: async refs => {
          refSearches.push([...refs])
          return new Map([
            ['shared-ref', 'uuid-shared'],
            ['deleted-ref', 'uuid-deleted'],
          ])
        },
      },
    })

    const unknownRefs = await fixture.eventStore.ingestEvents(
      fixture.dbClient,
      {
        token: 'token-1',
        events: [
          { id: 'event-add', class: 'VM', operation: 'add', ref: 'shared-ref', snapshot: { uuid: 'uuid-shared' } },
          { id: 'event-del-shared', class: 'VM', operation: 'del', ref: 'shared-ref' },
          { id: 'event-del', class: 'VM', operation: 'del', ref: 'deleted-ref' },
          { id: 'event-del-missing', class: 'VM', operation: 'del', ref: 'missing-deletion-ref' },
        ],
      },
      'session-1'
    )

    assert.deepStrictEqual(refSearches, [['shared-ref', 'missing-linked-ref', 'deleted-ref', 'missing-deletion-ref']])
    assert.deepStrictEqual(unknownRefs, new Set(['missing-linked-ref', 'missing-deletion-ref']))
    const historyQuery = fixture.queries.find(({ sql }) => sql.startsWith('INSERT INTO history'))
    assert.deepStrictEqual(historyQuery.params[0], ['uuid-shared', 'uuid-shared', 'uuid-deleted'])
    assert.deepStrictEqual(historyQuery.params[4], ['add', 'del', 'del'])
    const deleteQuery = fixture.queries.find(({ sql }) => sql.startsWith('DELETE FROM'))
    assert.deepStrictEqual(deleteQuery.params[0], ['uuid-shared', 'uuid-deleted'])
  })

  void test('coalesces modifications into prior adds and records known deletions', async function () {
    const batch = {
      token: 'token-1',
      events: [
        {
          id: 'event-add',
          class: 'VM',
          operation: 'add',
          ref: 'ref-add',
          snapshot: { uuid: 'uuid-add', value: 'add' },
        },
        {
          id: 'event-mod-1',
          class: 'VM',
          operation: 'mod',
          ref: 'ref-add',
          snapshot: { uuid: 'uuid-add', value: 'first-mod' },
        },
        {
          id: 'event-mod-2',
          class: 'VM',
          operation: 'mod',
          ref: 'ref-add',
          snapshot: { uuid: 'uuid-add', value: 'last-mod' },
        },
        {
          id: 'event-unmatched-mod',
          class: 'VM',
          operation: 'mod',
          ref: 'ref-unmatched',
          snapshot: { uuid: 'uuid-unmatched', value: 'unmatched-mod' },
        },
        { id: 'event-existing-del', class: 'VM', operation: 'del', ref: 'ref-existing-delete' },
      ],
    }
    const originalBatch = structuredClone(batch)
    const preparedRecords = []
    const persistedRecords = []
    const fixture = makeIngestFixture({
      onQuery: (sql, params) =>
        sql.startsWith('SELECT ref, uuid FROM ref_uuid')
          ? {
              rowCount: 1,
              rows: params[1].includes('ref-existing-delete')
                ? [{ ref: 'ref-existing-delete', uuid: 'uuid-deleted' }]
                : [],
            }
          : { rowCount: 0, rows: [] },
      prepareNonRefRecords: records => {
        preparedRecords.push(records)
        return { references: [] }
      },
      persistRefRecordsToDB: async (_dbClient, records) => persistedRecords.push(records),
      refStore: new ReferenceStore(tableNames.ref2UuidTableName, 'pool-ref'),
    })

    await fixture.eventStore.ingestEvents(fixture.dbClient, batch, 'session-1')

    const expectedSnapshots = [
      { uuid: 'uuid-add', value: 'last-mod' },
      { uuid: 'uuid-unmatched', value: 'unmatched-mod' },
    ]
    assert.deepStrictEqual(preparedRecords[0], expectedSnapshots)
    assert.deepStrictEqual(persistedRecords[0], expectedSnapshots)
    assert.deepStrictEqual(batch, originalBatch)

    const eventContentQuery = fixture.queries.find(({ sql }) => sql.startsWith('INSERT INTO events'))
    assert.deepStrictEqual(JSON.parse(eventContentQuery.params[1]), { ...originalBatch, events: [] })
    const historyQuery = fixture.queries.find(({ sql }) => sql.startsWith('INSERT INTO history'))
    assert.deepStrictEqual(historyQuery.params[0], ['uuid-add', 'uuid-unmatched', 'uuid-deleted'])
    assert.deepStrictEqual(historyQuery.params[4], ['add', 'mod', 'del'])
    const deleteQuery = fixture.queries.find(({ sql }) => sql.startsWith('DELETE FROM'))
    assert.deepStrictEqual(deleteQuery.params[0], ['uuid-deleted'])
  })

  void test('retries serialization failures raised by statements', async function () {
    let setLocalAttempts = 0
    const fixture = makeIngestFixture({
      onQuery: sql => {
        if (sql === 'SET LOCAL synchronous_commit = off;' && setLocalAttempts++ === 0) throw serializationError()
        return { rowCount: 0, rows: [] }
      },
    })

    await fixture.eventStore.ingestEvents(fixture.dbClient, { token: 'token-1', events: [] }, 'session-1')

    assert.strictEqual(queryCount(fixture.queries, 'BEGIN ISOLATION LEVEL SERIALIZABLE READ WRITE DEFERRABLE'), 2)
    assert.strictEqual(queryCount(fixture.queries, 'ROLLBACK'), 1)
    assert.strictEqual(queryCount(fixture.queries, 'COMMIT'), 1)
  })

  void test('stops after the configured number of serialization retries', async function () {
    const fixture = makeIngestFixture({
      onQuery: sql => (sql === 'COMMIT' ? Promise.reject(serializationError()) : { rows: [] }),
    })

    await assert.rejects(
      fixture.eventStore.ingestEvents(fixture.dbClient, { token: 'token-1', events: [] }, 'session-1'),
      error => {
        assert.strictEqual(error.cause.code, '40001')
        return true
      }
    )

    assert.strictEqual(queryCount(fixture.queries, 'BEGIN ISOLATION LEVEL SERIALIZABLE READ WRITE DEFERRABLE'), 4)
    assert.strictEqual(queryCount(fixture.queries, 'ROLLBACK'), 4)
    assert.strictEqual(queryCount(fixture.queries, 'COMMIT'), 4)
  })

  void test('does not retry non-serialization failures', async function () {
    const failure = new Error('database unavailable')
    const fixture = makeIngestFixture({
      onQuery: sql => (sql.startsWith('SET LOCAL') ? Promise.reject(failure) : { rows: [] }),
    })

    await assert.rejects(
      fixture.eventStore.ingestEvents(fixture.dbClient, { token: 'token-1', events: [] }, 'session-1'),
      error => {
        assert.strictEqual(error.cause, failure)
        return true
      }
    )

    assert.strictEqual(queryCount(fixture.queries, 'BEGIN ISOLATION LEVEL SERIALIZABLE READ WRITE DEFERRABLE'), 1)
    assert.strictEqual(queryCount(fixture.queries, 'ROLLBACK'), 1)
    assert.deepStrictEqual(fixture.referenceCacheMerges, [])
  })

  void test('propagates rollback failures without retrying', async function () {
    const rollbackFailure = new Error('connection lost during rollback')
    const fixture = makeIngestFixture({
      onQuery: sql => {
        if (sql.startsWith('SET LOCAL')) throw serializationError()
        if (sql === 'ROLLBACK') throw rollbackFailure
        return { rows: [] }
      },
    })

    await assert.rejects(
      fixture.eventStore.ingestEvents(fixture.dbClient, { token: 'token-1', events: [] }, 'session-1'),
      error => error === rollbackFailure
    )

    assert.strictEqual(queryCount(fixture.queries, 'BEGIN ISOLATION LEVEL SERIALIZABLE READ WRITE DEFERRABLE'), 1)
    assert.strictEqual(queryCount(fixture.queries, 'ROLLBACK'), 1)
    assert.deepStrictEqual(fixture.referenceCacheMerges, [])
  })

  void test('does not carry deletion snapshots into a retried attempt or mutate the input batch', async function () {
    let deleteSearches = 0
    let commitAttempts = 0
    const originalEvent = { id: 'event-del', class: 'VM', operation: 'del', ref: 'ref-del' }
    const fixture = makeIngestFixture({
      onQuery: sql => {
        if (sql === 'COMMIT' && commitAttempts++ === 0) throw serializationError()
        return { rows: [] }
      },
      refStore: {
        bulkRecordUuid: async () => {},
        bulkSearchUuid: async refs => {
          if ([...refs].length === 0) return new Map()
          return deleteSearches++ === 0 ? new Map([['ref-del', 'uuid-del']]) : new Map()
        },
        clearCache: () => {},
      },
    })

    await fixture.eventStore.ingestEvents(
      fixture.dbClient,
      { token: 'token-del', events: [originalEvent] },
      'session-1'
    )

    assert.strictEqual(originalEvent.snapshot, undefined)
    const deletes = fixture.queries.filter(({ sql }) => sql.startsWith('DELETE'))
    assert.strictEqual(deletes.length, 1)
    assert.strictEqual(queryCount(fixture.queries, 'COMMIT'), 2)
    assert.strictEqual(fixture.referenceCacheMerges.length, 1)
  })

  void test('recomputes broken-history operations on retry and records synthetic deletions', async function () {
    let addAlreadyExistsChecks = 0
    let commitAttempts = 0
    const refSearches = []
    const fixture = makeIngestFixture({
      onQuery: (sql, _params, _queries) => {
        if (sql === 'COMMIT' && commitAttempts++ === 0) throw serializationError()
        if (sql.startsWith('SELECT max(token)')) return { rows: [{ token: 'token-previous' }] }
        if (sql.startsWith('SELECT uuid FROM history WHERE uuid = ANY')) {
          return { rows: addAlreadyExistsChecks++ === 0 ? [{ uuid: 'uuid-add' }] : [] }
        }
        if (sql.startsWith('SELECT uuid, class FROM history')) return { rows: [{ uuid: 'uuid-missing', class: 'VM' }] }
        return { rows: [] }
      },
      collectRefsFromRecords: (_, collector) => collector.add('reference-link'),
      refStore: {
        bulkRecordUuid: async () => {},
        bulkSearchUuid: async refs => {
          refSearches.push([...refs])
          return new Map([
            ['reference-link', 'uuid-linked'],
            ['ref-del', 'uuid-del'],
          ])
        },
      },
    })
    const batch = {
      token: 'token-current',
      events: [
        { class: 'VM', operation: 'add', ref: 'ref-add', snapshot: { uuid: 'uuid-add' } },
        { class: 'VM', operation: 'del', ref: 'ref-del' },
      ],
    }
    const originalBatch = structuredClone(batch)

    await fixture.eventStore.ingestEvents(fixture.dbClient, batch, 'session-1', { expectedToken: 'token-previous' })

    const historyWrites = fixture.queries.filter(({ sql }) => sql.startsWith('INSERT INTO history'))
    assert.deepStrictEqual(
      historyWrites.map(({ params }) => [params[0], params[4]]),
      [
        [
          ['uuid-add', 'uuid-del', 'uuid-missing'],
          ['mod', 'del', 'del'],
        ],
        [
          ['uuid-add', 'uuid-del', 'uuid-missing'],
          ['add', 'del', 'del'],
        ],
      ]
    )
    assert.deepStrictEqual(refSearches, [
      ['reference-link', 'ref-del'],
      ['reference-link', 'ref-del'],
    ])
    const brokenHistoryQueries = fixture.queries.filter(({ sql }) => sql.startsWith('SELECT uuid, class FROM history'))
    assert.deepStrictEqual(
      brokenHistoryQueries.map(({ params }) => params[1]),
      [
        ['uuid-add', 'uuid-del'],
        ['uuid-add', 'uuid-del'],
      ]
    )
    assert.strictEqual(queryCount(fixture.queries, 'DELETE FROM "VM" WHERE uuid = ANY($1)'), 2)
    assert.deepStrictEqual(batch, originalBatch)
  })

  void test('does not cache reference mappings when their database insertion fails', async function () {
    const refStore = new ReferenceStore('ref_uuid', 'pool-ref')
    refStore._recordInMemory('existing-ref', 'existing-uuid')
    const failure = new Error('reference insert failed')
    const fixture = makeIngestFixture({
      onQuery: sql => {
        if (sql.includes('INSERT INTO ref_uuid')) throw failure
        return { rowCount: 0, rows: [] }
      },
      refStore,
    })

    await assert.rejects(
      fixture.eventStore.ingestEvents(
        fixture.dbClient,
        {
          token: 'token-1',
          events: [{ class: 'VM', operation: 'add', ref: 'new-ref', snapshot: { uuid: 'new-uuid' } }],
        },
        'session-1'
      ),
      error => error.cause === failure
    )

    assert.strictEqual(refStore.ref2Uuid.has('new-ref'), false)
    assert.strictEqual(refStore.ref2Uuid.get('existing-ref'), 'existing-uuid')
    assert.strictEqual(refStore.uuid2Ref.get('existing-uuid'), 'existing-ref')
    assert.deepStrictEqual(fixture.referenceCacheMerges, [])
    assert.strictEqual(queryCount(fixture.queries, 'ROLLBACK'), 1)
  })

  void test('discards commit-failed mappings and merges only the successful retry', async function () {
    let commitAttempts = 0
    const cachedDuringRollback = []
    const refStore = new ReferenceStore('ref_uuid', 'pool-ref')
    const fixture = makeIngestFixture({
      onQuery: sql => {
        if (sql === 'COMMIT' && commitAttempts++ === 0) throw serializationError()
        if (sql === 'ROLLBACK') cachedDuringRollback.push(refStore.ref2Uuid.has('new-ref'))
        return { rowCount: 0, rows: [] }
      },
      prepareNonRefRecords: () => ({ references: ['new-ref'] }),
      refStore,
    })

    await fixture.eventStore.ingestEvents(
      fixture.dbClient,
      { token: 'token-1', events: [{ class: 'VM', operation: 'add', ref: 'new-ref', snapshot: { uuid: 'new-uuid' } }] },
      'session-1'
    )

    assert.deepStrictEqual(cachedDuringRollback, [false])
    assert.strictEqual(refStore.ref2Uuid.get('new-ref'), 'new-uuid')
    assert.strictEqual(refStore.uuid2Ref.get('new-uuid'), 'new-ref')
    assert.deepStrictEqual(fixture.referenceCacheMerges, [fixture.referenceStoreOverlays[1]])
  })
})

void suite('ReferenceStore', function () {
  void test('returns undefined for cache misses and resolves cached values through overlays', function () {
    const refStore = new ReferenceStore('ref_uuid', 'pool-ref')
    refStore._recordInMemory('ref-1', 'uuid-1')
    const overlay = refStore.createOverlay()

    assert.strictEqual(refStore._getCachedRef('missing-ref'), undefined)
    assert.strictEqual(refStore._getCachedUuid('missing-uuid'), undefined)
    assert.strictEqual(refStore._getCachedRef(NULL_REF), null)
    assert.strictEqual(refStore._getCachedUuid(null), NULL_REF)
    assert.strictEqual(overlay._getCachedRef('ref-1'), 'uuid-1')
    assert.strictEqual(overlay._getCachedUuid('uuid-1'), 'ref-1')
    assert.strictEqual(overlay._getCachedRef('missing-ref'), undefined)
    assert.strictEqual(overlay._getCachedUuid('missing-uuid'), undefined)
  })

  void test('rejects undefined cache mappings without modifying either cache', function () {
    const refStore = new ReferenceStore('ref_uuid', 'pool-ref')

    assert.throws(() => refStore._recordInMemory(undefined, 'uuid-1'), /cannot be undefined/)
    assert.throws(() => refStore._recordInMemory('ref-1', undefined), /cannot be undefined/)

    assert.deepStrictEqual([...refStore.ref2Uuid], [])
    assert.deepStrictEqual([...refStore.uuid2Ref], [])
  })

  void test('keeps the NULL_REF mapping independent from cache contents', async function () {
    const refStore = new ReferenceStore('ref_uuid', 'pool-ref')
    refStore.ref2Uuid.clear()
    refStore.uuid2Ref.clear()
    const queries = []
    const dbClient = {
      query: async (...args) => {
        queries.push(args)
        return { rowCount: 0, rows: [] }
      },
    }

    assert.deepStrictEqual(await refStore.bulkSearchUuid([NULL_REF], dbClient), new Map([[NULL_REF, null]]))
    assert.deepStrictEqual(await refStore.bulkSearchRef(dbClient, [null]), new Map([[null, NULL_REF]]))
    assert.strictEqual(refStore._getCachedRef(NULL_REF), null)
    assert.strictEqual(refStore._getCachedUuid(null), NULL_REF)
    assert.deepStrictEqual(queries, [])
  })

  void test('evicts entries over capacity and reloads them from the database in both directions', async function () {
    const refStore = new ReferenceStore('ref_uuid', 'pool-ref')
    refStore.ref2Uuid.max = 2
    refStore.uuid2Ref.max = 2
    refStore._recordInMemory('ref-1', 'uuid-1')
    refStore._recordInMemory('ref-2', 'uuid-2')
    refStore._recordInMemory('ref-3', 'uuid-3')
    const uuidByRef = new Map([
      ['ref-1', 'uuid-1'],
      ['ref-2', 'uuid-2'],
      ['ref-3', 'uuid-3'],
    ])
    const refByUuid = new Map([...uuidByRef].map(([ref, uuid]) => [uuid, ref]))
    const queries = []
    const dbClient = {
      query: async (sql, params) => {
        queries.push({ sql, params })
        const key = params[1][0]
        const ref = sql.includes('ref = ANY') ? key : refByUuid.get(key)
        return { rowCount: 1, rows: [{ ref, uuid: uuidByRef.get(ref) }] }
      },
    }

    assert.strictEqual(refStore.ref2Uuid.size, 2)
    assert.strictEqual(refStore.uuid2Ref.size, 2)
    const missingRef = ['ref-1', 'ref-2', 'ref-3'].find(ref => !refStore.ref2Uuid.has(ref))
    const missingUuid = ['uuid-1', 'uuid-2', 'uuid-3'].find(uuid => !refStore.uuid2Ref.has(uuid))
    const [byRef, byUuid] = await Promise.all([
      refStore.bulkSearchUuid([missingRef], dbClient),
      refStore.bulkSearchRef(dbClient, [missingUuid]),
    ])

    assert.deepStrictEqual(byRef, new Map([[missingRef, uuidByRef.get(missingRef)]]))
    assert.deepStrictEqual(byUuid, new Map([[missingUuid, refByUuid.get(missingUuid)]]))
    assert.strictEqual(queries.length, 2)
  })

  void test('reloads expired entries from the database in both directions', async function () {
    const refStore = new ReferenceStore('ref_uuid', 'pool-ref')
    refStore._recordInMemory('expired-ref', 'expired-uuid')
    refStore.ref2Uuid.setTTL('expired-ref', 1)
    refStore.uuid2Ref.setTTL('expired-uuid', 1)
    await new Promise(resolve => setTimeout(resolve, 10))
    const queries = []
    const dbClient = {
      query: async (sql, params) => {
        queries.push({ sql, params })
        return { rowCount: 1, rows: [{ ref: 'expired-ref', uuid: 'expired-uuid' }] }
      },
    }

    assert.strictEqual(refStore._getCachedRef('expired-ref'), undefined)
    assert.strictEqual(refStore._getCachedUuid('expired-uuid'), undefined)
    const [byRef, byUuid] = await Promise.all([
      refStore.bulkSearchUuid(['expired-ref'], dbClient),
      refStore.bulkSearchRef(dbClient, ['expired-uuid']),
    ])

    assert.deepStrictEqual(byRef, new Map([['expired-ref', 'expired-uuid']]))
    assert.deepStrictEqual(byUuid, new Map([['expired-uuid', 'expired-ref']]))
    assert.strictEqual(queries.length, 2)
  })

  void test('stages new and database-loaded mappings until an overlay is merged', async function () {
    const refStore = new ReferenceStore('ref_uuid', 'pool-ref')
    refStore._recordInMemory('existing-ref', 'existing-uuid')
    refStore._recordInMemory('replace-ref', 'old-uuid')
    const overlay = refStore.createOverlay()
    const queries = []
    const dbClient = {
      query: async (sql, params) => {
        queries.push({ sql, params })
        if (sql.startsWith('SELECT ref, uuid') && sql.includes('ref = ANY')) {
          return { rowCount: 1, rows: [{ ref: 'loaded-ref', uuid: 'loaded-uuid' }] }
        }
        if (sql.startsWith('SELECT ref, uuid') && sql.includes('uuid = ANY')) {
          return { rowCount: 1, rows: [{ ref: 'reverse-loaded-ref', uuid: 'reverse-loaded-uuid' }] }
        }
        return { rowCount: 0, rows: [] }
      },
    }

    await overlay.bulkRecordUuid(
      [
        ['replace-ref', 'new-uuid'],
        ['new-ref', 'new-uuid-2'],
      ],
      dbClient
    )
    const refs = await overlay.bulkSearchUuid(['existing-ref', 'new-ref', 'loaded-ref'], dbClient)
    const reverseRefs = await overlay.bulkSearchRef(dbClient, ['existing-uuid', 'reverse-loaded-uuid'])

    assert.deepStrictEqual(
      [...refs],
      [
        ['existing-ref', 'existing-uuid'],
        ['new-ref', 'new-uuid-2'],
        ['loaded-ref', 'loaded-uuid'],
      ]
    )
    assert.deepStrictEqual(
      [...reverseRefs],
      [
        ['existing-uuid', 'existing-ref'],
        ['reverse-loaded-uuid', 'reverse-loaded-ref'],
      ]
    )
    assert.strictEqual(refStore.ref2Uuid.has('new-ref'), false)
    assert.strictEqual(refStore.ref2Uuid.has('loaded-ref'), false)
    assert.strictEqual(refStore.ref2Uuid.has('reverse-loaded-ref'), false)
    assert.strictEqual(refStore.ref2Uuid.get('replace-ref'), 'old-uuid')
    assert.strictEqual(refStore.uuid2Ref.has('reverse-loaded-uuid'), false)

    overlay.mergeCache()

    assert.strictEqual(refStore.ref2Uuid.get('replace-ref'), 'new-uuid')
    assert.strictEqual(refStore.ref2Uuid.get('new-ref'), 'new-uuid-2')
    assert.strictEqual(refStore.ref2Uuid.get('loaded-ref'), 'loaded-uuid')
    assert.strictEqual(refStore.uuid2Ref.get('reverse-loaded-uuid'), 'reverse-loaded-ref')
    assert.strictEqual(refStore._getCachedRef(NULL_REF), null)
    assert.strictEqual(refStore._getCachedUuid(null), NULL_REF)
    assert.strictEqual(queries.length, 3)
  })
})

void suite('createClassNameFixer', function () {
  void test('restores class names and preserves event and batch fields without mutating the input', function () {
    const fix = createClassNameFixer({ VM: {}, VBD: {}, host: {} })
    const snapshot = { uuid: 'uuid-1' }
    const batch = {
      token: 'token-1',
      events: [
        { class: 'vm', operation: 'add', ref: 'ref-1', snapshot },
        { class: 'vbd', operation: 'del', ref: 'ref-2' },
        { class: 'host', operation: 'mod', ref: 'ref-3' },
      ],
      valid_ref_counts: { vm: 2, vbd: 0, host: 1 },
    }
    const original = structuredClone(batch)

    const result = fix(batch)

    assert.deepStrictEqual(result, {
      token: 'token-1',
      events: [
        { class: 'VM', operation: 'add', ref: 'ref-1', snapshot },
        { class: 'VBD', operation: 'del', ref: 'ref-2' },
        { class: 'host', operation: 'mod', ref: 'ref-3' },
      ],
      valid_ref_counts: { VM: 2, VBD: 0, host: 1 },
    })
    assert.deepStrictEqual(batch, original)
    assert.notStrictEqual(result, batch)
    assert.notStrictEqual(result.events, batch.events)
    assert.notStrictEqual(result.valid_ref_counts, batch.valid_ref_counts)
    for (let i = 0; i < batch.events.length; i++) {
      assert.notStrictEqual(result.events[i], batch.events[i])
    }
    assert.strictEqual(result.events[0].snapshot, snapshot)
  })

  void test('retains unknown events with an undefined class and removes unknown counts', function () {
    const fix = createClassNameFixer({ VM: {} })
    const result = fix({
      events: [
        { class: 'unknown', ref: 'ref-1' },
        { class: 'vm', ref: 'ref-2' },
      ],
      valid_ref_counts: { unknown: 3, vm: 1 },
    })

    assert.deepStrictEqual(result, {
      events: [
        { class: undefined, ref: 'ref-1' },
        { class: 'VM', ref: 'ref-2' },
      ],
      valid_ref_counts: { VM: 1 },
    })
  })

  void test('handles empty batches and can be reused', function () {
    const fix = createClassNameFixer({ VM: {} })
    assert.deepStrictEqual(fix({ token: 'empty', events: [], valid_ref_counts: {} }), {
      token: 'empty',
      events: [],
      valid_ref_counts: {},
    })
    assert.deepStrictEqual(fix({ events: [{ class: 'vm' }], valid_ref_counts: { vm: 1 } }), {
      events: [{ class: 'VM' }],
      valid_ref_counts: { VM: 1 },
    })
  })
})
