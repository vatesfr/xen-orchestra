import * as assert from 'node:assert'
import { after, afterEach, before, beforeEach, suite, test } from 'node:test'
import { escapeIdentifier } from 'pg'
import { convertClassesToTables, createViewsDDL, createViewNames } from '../src/db.mjs'
import { createEventModels } from '../src/db_history.mjs'
import { EventStore } from '../src/event_store.mjs'
import { setupDatabase } from './database.mjs'

void suite('EventStore tests', function () {
  const database = setupDatabase({ after, afterEach, before, beforeEach })
  const random_slug = (Math.random() + 1).toString(36).substring(2)
  const schema_prefix = 'test_es_' + random_slug
  const TABLE_SCHEMA = schema_prefix + '_xapi'
  const VIEW_SCHEMA = schema_prefix + '_xapi_view'
  const EVENT_SCHEMA = schema_prefix + '_xapi_events'
  let dbClient = null
  let eventStore = null
  let xapiDbClasses = null
  let historyTableName = null

  const vmEvent = event => ({ class: 'VM', ...event })
  const ingest = (token, events, counts, session) =>
    eventStore.ingestEvents(dbClient, { token, events, valid_ref_counts: counts }, session)

  beforeEach(async function () {
    dbClient = database.dbClient
    await dbClient.query(`CREATE SCHEMA ${escapeIdentifier(TABLE_SCHEMA)}`)
    await dbClient.query(`CREATE SCHEMA ${escapeIdentifier(EVENT_SCHEMA)}`)
    await dbClient.query(`CREATE SCHEMA ${escapeIdentifier(VIEW_SCHEMA)}`)

    const classesDict = {
      host: {
        name: 'host',
        fields: {
          uuid: { name: 'uuid', type: 'string' },
          name_label: { name: 'name_label', type: 'string' },
        },
      },
      VM: {
        name: 'VM',
        fields: {
          uuid: { name: 'uuid', type: 'string' },
          name_label: { name: 'name_label', type: 'string' },
          power_state: { name: 'power_state', type: 'string' },
          host: { name: 'host', type: 'host ref' },
        },
      },
    }

    xapiDbClasses = convertClassesToTables(classesDict, TABLE_SCHEMA)

    // Run DDL for classes
    for (const cls of Object.values(xapiDbClasses)) {
      const ddl = cls.getDDL()
      for (const statement of ddl) {
        await dbClient.query(statement)
      }
    }

    // Run DDL for views
    const viewNames = createViewNames(VIEW_SCHEMA, Object.values(xapiDbClasses))
    const { statements: viewDDL } = createViewsDDL(VIEW_SCHEMA, xapiDbClasses, viewNames)
    for (const statement of viewDDL) {
      await dbClient.query(statement)
    }

    // Run DDL for history
    const eventModels = await createEventModels(EVENT_SCHEMA)
    const historyDDL = eventModels.getDDL()
    for (const statement of historyDDL) {
      await dbClient.query(statement)
    }
    historyTableName = eventModels.historyTableName

    eventStore = new EventStore(
      xapiDbClasses,
      {
        eventTableName: eventModels.eventTableName,
        historyTableName: eventModels.historyTableName,
        ref2UuidTableName: eventModels.ref2UuidTableName,
      },
      'pool_ref_1',
      viewNames
    )
  })

  void test('ingestEvents can add a new record', async function () {
    const eventBatch = {
      token: 'token1',
      events: [
        vmEvent({
          id: '1',
          timestamp: '2026-04-14T21:00:00Z',
          ref: 'OpaqueRef:vm1',
          operation: 'add',
          snapshot: {
            uuid: 'uuid-vm1',
            name_label: 'My VM',
            power_state: 'Halted',
            host: 'OpaqueRef:host1',
          },
        }),
      ],
      valid_ref_counts: { VM: 1 },
    }

    const unknownRefs = await ingest(eventBatch.token, eventBatch.events, eventBatch.valid_ref_counts, 'session1')
    assert.strictEqual(unknownRefs.size, 1) // Host ref is unknown
    assert.ok(unknownRefs.has('OpaqueRef:host1'))

    // Check if record is in DB
    const records = (await dbClient.query(`SELECT * FROM ${xapiDbClasses.VM.getTableNameEsc()}`)).rows
    assert.strictEqual(records.length, 1)
    assert.strictEqual(records[0].uuid, 'uuid-vm1')
    assert.strictEqual(records[0].name_label, 'My VM')

    // Check history
    const history = (await dbClient.query(`SELECT * FROM ${historyTableName} WHERE class = 'VM'`)).rows
    assert.strictEqual(history.length, 1)
    assert.strictEqual(history[0].uuid, 'uuid-vm1')
    assert.strictEqual(history[0].last_operation, 'add')
  })

  void test('ingestEvents coalesces modifications after an add in the same batch', async function () {
    const eventBatch = {
      token: 'token-add-mod',
      events: [
        vmEvent({
          id: '1',
          ref: 'OpaqueRef:vm-add-mod',
          operation: 'add',
          snapshot: { uuid: 'uuid-vm-add-mod', name_label: 'Initial VM', power_state: 'Halted' },
        }),
        vmEvent({
          id: '2',
          ref: 'OpaqueRef:vm-add-mod',
          operation: 'mod',
          snapshot: { uuid: 'uuid-vm-add-mod', name_label: 'Updated VM', power_state: 'Running' },
        }),
        vmEvent({
          id: '3',
          ref: 'OpaqueRef:vm-add-mod',
          operation: 'mod',
          snapshot: { uuid: 'uuid-vm-add-mod', name_label: 'Latest VM', power_state: 'Running' },
        }),
      ],
      valid_ref_counts: { VM: 1 },
    }

    await ingest(eventBatch.token, eventBatch.events, eventBatch.valid_ref_counts, 'session1')

    const records = (await dbClient.query(`SELECT * FROM ${xapiDbClasses.VM.getTableNameEsc()}`)).rows
    assert.strictEqual(records.length, 1)
    assert.strictEqual(records[0].uuid, 'uuid-vm-add-mod')
    assert.strictEqual(records[0].name_label, 'Latest VM')
    assert.strictEqual(records[0].power_state, 'Running')

    const history = (await dbClient.query(`SELECT * FROM ${historyTableName} WHERE class = 'VM'`)).rows
    assert.strictEqual(history.length, 1)
    assert.strictEqual(history[0].uuid, 'uuid-vm-add-mod')
    assert.strictEqual(history[0].last_operation, 'add')
  })

  void test('ingestEvents can modify an existing record', async function () {
    // First add
    await ingest(
      'token1',
      [
        vmEvent({
          id: '1',
          ref: 'OpaqueRef:vm1',
          operation: 'add',
          snapshot: { uuid: 'uuid-vm1', name_label: 'My VM', power_state: 'Halted' },
        }),
      ],
      { VM: 1 },
      'session1'
    )

    // Then modify
    const modEventBatch = {
      token: 'token2',
      events: [
        vmEvent({
          id: '2',
          timestamp: '2026-04-14T21:05:00Z',
          ref: 'OpaqueRef:vm1',
          operation: 'mod',
          snapshot: {
            uuid: 'uuid-vm1',
            name_label: 'My Updated VM',
            power_state: 'Running',
          },
        }),
      ],
      valid_ref_counts: { VM: 1 },
    }

    await ingest(modEventBatch.token, modEventBatch.events, modEventBatch.valid_ref_counts, 'session1')

    const records = (await dbClient.query(`SELECT * FROM ${xapiDbClasses.VM.getTableNameEsc()}`)).rows
    assert.strictEqual(records.length, 1)
    assert.strictEqual(records[0].name_label, 'My Updated VM')
    assert.strictEqual(records[0].power_state, 'Running')

    const history = (await dbClient.query(`SELECT * FROM ${historyTableName} WHERE class = 'VM'`)).rows
    assert.strictEqual(history[0].last_operation, 'mod')
  })

  void test('ingestEvents can delete a record', async function () {
    // First add
    await ingest(
      'token1',
      [
        vmEvent({
          id: '1',
          ref: 'OpaqueRef:vm1',
          operation: 'add',
          snapshot: { uuid: 'uuid-vm1', name_label: 'My VM', power_state: 'Halted' },
        }),
      ],
      { VM: 1 },
      'session1'
    )

    // Then delete
    const delEvenBatch = {
      token: 'token2',
      events: [
        vmEvent({
          id: '2',
          timestamp: '2026-04-14T21:10:00Z',
          ref: 'OpaqueRef:vm1',
          operation: 'del',
        }),
      ],
      valid_ref_counts: { VM: 0 },
    }

    await ingest(delEvenBatch.token, delEvenBatch.events, delEvenBatch.valid_ref_counts, 'session1')

    const records = (await dbClient.query(`SELECT * FROM ${xapiDbClasses.VM.getTableNameEsc()}`)).rows
    assert.strictEqual(records.length, 0)

    const history = (await dbClient.query(`SELECT * FROM ${historyTableName} WHERE class = 'VM'`)).rows
    assert.strictEqual(history[0].last_operation, 'del')
  })

  void test('ingestEvents ignores deletion events for unknown references', async function () {
    await ingest(
      'token1',
      [vmEvent({ id: '1', ref: 'OpaqueRef:vm1', operation: 'add', snapshot: { uuid: 'uuid-vm1', name_label: 'VM1' } })],
      { VM: 1 },
      'session1'
    )

    await ingest(
      'token2',
      [
        vmEvent({ id: '2', ref: 'OpaqueRef:missing', operation: 'del' }),
        vmEvent({ id: '3', ref: 'OpaqueRef:vm1', operation: 'del' }),
        vmEvent({ id: '4', ref: 'OpaqueRef:vm2', operation: 'add', snapshot: { uuid: 'uuid-vm2', name_label: 'VM2' } }),
      ],
      { VM: 1 },
      'session1'
    )

    const records = (await dbClient.query(`SELECT uuid FROM ${xapiDbClasses.VM.getTableNameEsc()}`)).rows
    assert.deepStrictEqual(
      records.map(record => record.uuid),
      ['uuid-vm2']
    )

    const history = (await dbClient.query(`SELECT uuid, last_operation FROM ${historyTableName} WHERE class = 'VM'`))
      .rows
    assert.deepStrictEqual(
      history.sort((a, b) => a.uuid.localeCompare(b.uuid)),
      [
        { uuid: 'uuid-vm1', last_operation: 'del' },
        { uuid: 'uuid-vm2', last_operation: 'add' },
      ]
    )
  })

  void test('ingestEvents reconciles a recovered snapshot with existing object history', async function () {
    await ingest(
      'token1',
      [
        vmEvent({ id: '1', ref: 'OpaqueRef:vm1', operation: 'add', snapshot: { uuid: 'uuid-vm1', name_label: 'VM1' } }),
        vmEvent({ id: '2', ref: 'OpaqueRef:vm2', operation: 'add', snapshot: { uuid: 'uuid-vm2', name_label: 'VM2' } }),
        vmEvent({ id: '3', ref: 'OpaqueRef:vm3', operation: 'add', snapshot: { uuid: 'uuid-vm3', name_label: 'VM3' } }),
      ],
      { VM: 3 },
      'session1'
    )

    await eventStore.ingestEvents(
      dbClient,
      {
        token: 'token2',
        events: [
          vmEvent({
            id: '4',
            ref: 'OpaqueRef:vm1',
            operation: 'add',
            snapshot: { uuid: 'uuid-vm1', name_label: 'Updated VM1' },
          }),
          vmEvent({
            id: '5',
            ref: 'OpaqueRef:vm4',
            operation: 'add',
            snapshot: { uuid: 'uuid-vm4', name_label: 'VM4' },
          }),
          vmEvent({ id: '6', ref: 'OpaqueRef:vm3', operation: 'del' }),
        ],
        valid_ref_counts: { VM: 2 },
      },
      'session1',
      { expectedToken: 'token1' }
    )

    const records = (
      await dbClient.query(`SELECT uuid, name_label FROM ${xapiDbClasses.VM.getTableNameEsc()} ORDER BY uuid`)
    ).rows
    assert.deepStrictEqual(records, [
      { uuid: 'uuid-vm1', name_label: 'Updated VM1' },
      { uuid: 'uuid-vm4', name_label: 'VM4' },
    ])

    const history = (
      await dbClient.query(
        `SELECT uuid, created_before_token, operation_before_token, last_operation FROM ${historyTableName} WHERE class = 'VM' ORDER BY uuid`
      )
    ).rows
    assert.deepStrictEqual(history, [
      { uuid: 'uuid-vm1', created_before_token: 'token1', operation_before_token: 'token2', last_operation: 'mod' },
      { uuid: 'uuid-vm2', created_before_token: 'token1', operation_before_token: 'token2', last_operation: 'del' },
      { uuid: 'uuid-vm3', created_before_token: 'token1', operation_before_token: 'token2', last_operation: 'del' },
      { uuid: 'uuid-vm4', created_before_token: 'token2', operation_before_token: 'token2', last_operation: 'add' },
    ])

    const recovered = await eventStore.eventsFrom(dbClient, 'token1')
    const eventDetails = recovered.events.map(({ id, timestamp, class: className, operation, ref, snapshot }) => ({
      id,
      timestamp,
      class: className,
      operation,
      ref,
      uuid: snapshot?.uuid,
      name_label: snapshot?.name_label,
    }))
    assert.deepStrictEqual(eventDetails.slice(0, 2), [
      {
        id: '0',
        timestamp: '0.0',
        class: 'VM',
        operation: 'add',
        ref: 'OpaqueRef:vm4',
        uuid: 'uuid-vm4',
        name_label: 'VM4',
      },
      {
        id: '0',
        timestamp: '0.0',
        class: 'VM',
        operation: 'mod',
        ref: 'OpaqueRef:vm1',
        uuid: 'uuid-vm1',
        name_label: 'Updated VM1',
      },
    ])
    assert.deepStrictEqual(
      eventDetails.slice(2).sort((a, b) => a.ref.localeCompare(b.ref)),
      [
        {
          id: '0',
          timestamp: '0.0',
          class: 'VM',
          operation: 'del',
          ref: 'OpaqueRef:vm2',
          uuid: undefined,
          name_label: undefined,
        },
        {
          id: '0',
          timestamp: '0.0',
          class: 'VM',
          operation: 'del',
          ref: 'OpaqueRef:vm3',
          uuid: undefined,
          name_label: undefined,
        },
      ]
    )
    assert.strictEqual(recovered.valid_ref_counts.VM, 2)
  })

  void test('ingestEvents reconciles an empty recovered snapshot as deletions', async function () {
    await ingest(
      'token1',
      [vmEvent({ id: '1', ref: 'OpaqueRef:vm1', operation: 'add', snapshot: { uuid: 'uuid-vm1', name_label: 'VM1' } })],
      { VM: 1 },
      'session1'
    )

    await eventStore.ingestEvents(dbClient, { token: 'token2', events: [], valid_ref_counts: { VM: 0 } }, 'session1', {
      expectedToken: 'token1',
    })

    const records = (await dbClient.query(`SELECT uuid FROM ${xapiDbClasses.VM.getTableNameEsc()}`)).rows
    assert.deepStrictEqual(records, [])
    const events = await eventStore.eventsFrom(dbClient, 'token1')
    assert.deepStrictEqual(
      events.events.map(event => [event.operation, event.ref]),
      [['del', 'OpaqueRef:vm1']]
    )
    assert.strictEqual(events.valid_ref_counts.VM, 0)
  })

  void test('ingestEvents ignores a recovered snapshot after the database token advances', async function () {
    await ingest(
      'token1',
      [vmEvent({ id: '1', ref: 'OpaqueRef:vm1', operation: 'add', snapshot: { uuid: 'uuid-vm1', name_label: 'VM1' } })],
      { VM: 1 },
      'session1'
    )
    await ingest(
      'token2',
      [vmEvent({ id: '2', ref: 'OpaqueRef:vm2', operation: 'add', snapshot: { uuid: 'uuid-vm2', name_label: 'VM2' } })],
      { VM: 2 },
      'session1'
    )

    await eventStore.ingestEvents(
      dbClient,
      {
        token: 'token3',
        events: [
          vmEvent({
            id: '3',
            ref: 'OpaqueRef:vm3',
            operation: 'add',
            snapshot: { uuid: 'uuid-vm3', name_label: 'VM3' },
          }),
        ],
        valid_ref_counts: { VM: 1 },
      },
      'session1',
      { expectedToken: 'token1' }
    )

    assert.strictEqual(await eventStore.getLastToken(dbClient), 'token2')
    const records = (await dbClient.query(`SELECT uuid FROM ${xapiDbClasses.VM.getTableNameEsc()} ORDER BY uuid`)).rows
    assert.deepStrictEqual(records, [{ uuid: 'uuid-vm1' }, { uuid: 'uuid-vm2' }])
    const eventRows = (await dbClient.query(`SELECT token FROM ${eventStore.eventTableName} ORDER BY token`)).rows
    assert.deepStrictEqual(eventRows, [{ token: 'token1' }, { token: 'token2' }])
  })

  void test('ingestEvents rolls back snapshot reconciliation when deletion fails', async function (t) {
    await ingest(
      'token1',
      [vmEvent({ id: '1', ref: 'OpaqueRef:vm1', operation: 'add', snapshot: { uuid: 'uuid-vm1', name_label: 'VM1' } })],
      { VM: 1 },
      'session1'
    )

    const deleteError = new Error('injected delete failure')
    const query = dbClient.query.bind(dbClient)
    t.mock.method(dbClient, 'query', async (statement, ...args) => {
      if (typeof statement === 'string' && statement.startsWith(`DELETE FROM ${xapiDbClasses.VM.getTableNameEsc()}`)) {
        throw deleteError
      }
      return await query(statement, ...args)
    })

    await assert.rejects(
      eventStore.ingestEvents(dbClient, { token: 'token2', events: [], valid_ref_counts: { VM: 0 } }, 'session1', {
        expectedToken: 'token1',
      }),
      error => error.cause === deleteError
    )

    assert.strictEqual(await eventStore.getLastToken(dbClient), 'token1')
    const records = (await dbClient.query(`SELECT uuid FROM ${xapiDbClasses.VM.getTableNameEsc()}`)).rows
    assert.deepStrictEqual(records, [{ uuid: 'uuid-vm1' }])
    const history = (await dbClient.query(`SELECT last_operation FROM ${historyTableName} WHERE uuid = 'uuid-vm1'`))
      .rows
    assert.deepStrictEqual(history, [{ last_operation: 'add' }])
  })

  void test('eventsFrom can retrieve events', async function () {
    await ingest(
      'token1',
      [
        vmEvent({
          id: '1',
          ref: 'OpaqueRef:vm1',
          operation: 'add',
          snapshot: { uuid: 'uuid-vm1', name_label: 'VM1', power_state: 'Halted' },
        }),
      ],
      { VM: 1 },
      'session1'
    )

    await ingest(
      'token2',
      [
        vmEvent({
          id: '2',
          ref: 'OpaqueRef:vm2',
          operation: 'add',
          snapshot: { uuid: 'uuid-vm2', name_label: 'VM2', power_state: 'Halted' },
        }),
      ],
      { VM: 2 },
      'session1'
    )

    const result = await eventStore.eventsFrom(dbClient, 'token1')
    assert.strictEqual(result.token, 'token2')
    assert.strictEqual(result.events.length, 1)
    assert.strictEqual(result.events[0].ref, 'OpaqueRef:vm2')
    assert.strictEqual(result.events[0].operation, 'add')
  })

  void test('ingestEvents filters events with unknown classes', async function () {
    const eventBatch = {
      token: 'token1',
      events: [
        {
          id: '1',
          timestamp: '2026-04-14T21:00:00Z',
          class: 'UNKNOWN_CLASS',
          ref: 'OpaqueRef:unknown1',
          operation: 'add',
          snapshot: { uuid: 'uuid-unknown1' },
        },
        vmEvent({
          id: '2',
          timestamp: '2026-04-14T21:00:00Z',
          ref: 'OpaqueRef:vm1',
          operation: 'add',
          snapshot: { uuid: 'uuid-vm1', name_label: 'VM1' },
        }),
      ],
      valid_ref_counts: { VM: 1 },
    }

    await ingest(eventBatch.token, eventBatch.events, eventBatch.valid_ref_counts, 'session1')

    // VM should be ingested, UNKNOWN_CLASS should be ignored
    const records = (await dbClient.query(`SELECT * FROM ${xapiDbClasses.VM.getTableNameEsc()}`)).rows
    assert.strictEqual(records.length, 1)
    assert.strictEqual(records[0].uuid, 'uuid-vm1')
  })

  void test('convertBatchOfViewRecords converts references', async function () {
    const vmUuid = 'uuid-vm1'
    const vmRef = 'OpaqueRef:vm1'
    const hostUuid = 'uuid-host1'
    const hostRef = 'OpaqueRef:host1'

    // Setup references in refStore
    await eventStore.refStore.bulkRecordUuid(
      [
        [vmRef, vmUuid],
        [hostRef, hostUuid],
      ],
      dbClient
    )
    const batchPerClass = {
      VM: [
        {
          uuid: vmUuid,
          name_label: 'My VM',
          host: hostUuid,
        },
      ],
    }
    const { batchPerClass: resultBatch, converter } = await eventStore.convertBatchOfViewRecords(
      dbClient,
      batchPerClass
    )
    assert.strictEqual(converter(vmUuid), vmRef)
    assert.strictEqual(converter(hostUuid), hostRef)
    // host field should be converted to hostRef
    assert.strictEqual(resultBatch.VM[0].host, hostRef)
  })

  void test('get_all_records returns all records for a class indexed by ref', async function () {
    const vmUuid = 'uuid-vm-all-1'
    const vmRef = 'OpaqueRef:vm-all-1'
    // Ingest a record first
    await ingest(
      'token-all',
      [
        vmEvent({
          id: 'all-1',
          ref: vmRef,
          operation: 'add',
          snapshot: { uuid: vmUuid, name_label: 'VM ALL 1', power_state: 'Halted' },
        }),
      ],
      { VM: 1 },
      'session-all'
    )
    const records = await eventStore.get_all_records(dbClient, 'VM')
    assert.ok(records[vmRef])
    assert.strictEqual(records[vmRef].uuid, vmUuid)
    assert.strictEqual(records[vmRef].name_label, 'VM ALL 1')
  })

  void test('eventsFrom covers mod and del events properly', async function () {
    const vmUuid = 'uuid-vm-events-proper'
    const vmRef = 'OpaqueRef:vm-events-proper'
    // 1. Add record
    await ingest(
      'token-p1',
      [
        vmEvent({
          id: 'p1',
          ref: vmRef,
          operation: 'add',
          snapshot: { uuid: vmUuid, name_label: 'VM Events 1', power_state: 'Halted' },
        }),
      ],
      { VM: 1 },
      'session-p1'
    )
    // 2. Mod record
    await ingest(
      'token-p2',
      [
        vmEvent({
          id: 'p2',
          ref: vmRef,
          operation: 'mod',
          snapshot: { uuid: vmUuid, name_label: 'VM Events 1 Mod', power_state: 'Running' },
        }),
      ],
      { VM: 1 },
      'session-p1'
    )
    // Now check for mod event
    const resultMod = await eventStore.eventsFrom(dbClient, 'token-p1')
    assert.strictEqual(resultMod.token, 'token-p2')
    const modEvent = resultMod.events.find(e => e.operation === 'mod' && e.ref === vmRef)
    assert.ok(modEvent, 'Mod event should be present')
    assert.strictEqual(modEvent.snapshot.name_label, 'VM Events 1 Mod')
    // 3. Del record
    await ingest('token-p3', [vmEvent({ id: 'p3', ref: vmRef, operation: 'del' })], { VM: 0 }, 'session-p1')
    // Now check for del event
    const resultDel = await eventStore.eventsFrom(dbClient, 'token-p2')
    assert.strictEqual(resultDel.token, 'token-p3')
    const delEvent = resultDel.events.find(e => e.operation === 'del' && e.ref === vmRef)
    assert.ok(delEvent, 'Del event should be present')
  })
})
