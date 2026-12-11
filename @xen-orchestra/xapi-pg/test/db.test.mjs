import * as assert from 'node:assert'
import { suite, test } from 'node:test'
import { xapi2DbField, xapi2DbRefField, XapiDBClass, rows2Columns } from '../src/db.mjs'
import { UUID_TYPE, VARCHAR_255, XAPI_PRIMITIVE_TYPES_MAP, JSON_TYPE } from '../src/types.mjs'

function createClass(name, fields = {}) {
  return new XapiDBClass({ name, fields }, 'schema')
}

function createClassesWithUuid() {
  const source = createClass('clz', { uuid: { name: 'uuid', type: 'string' } })
  const target = createClass('cls', { uuid: { name: 'uuid', type: 'string' } })
  source.convertNonRefFieldsToDbModel()
  target.convertNonRefFieldsToDbModel()
  return { source, target }
}

void suite('simple tests', function () {
  for (const [name, type, sequelizeType] of [
    ['string', 'string', XAPI_PRIMITIVE_TYPES_MAP.string],
    ['enum', 'enum lol', VARCHAR_255],
    ['datetime', 'datetime', XAPI_PRIMITIVE_TYPES_MAP.datetime],
    ['simple Set', 'string set', JSON_TYPE],
    ['non-simple Set', 'string set set', JSON_TYPE],
    ['simple Map', '(string -> int) map', JSON_TYPE],
  ]) {
    void test(`xapi2DbField can transform a ${name} field`, function () {
      const actual = xapi2DbField('clz', 'field', type, 'desc')
      assert.partialDeepStrictEqual(actual, {
        name: 'field',
        type,
        isRef: false,
        isSeparateTable: false,
        throughTableName: null,
        sequelizeDef: { type: sequelizeType },
      })
    })
  }

  void test('xapi2DbField can transform the uuid field', function () {
    const actual2 = xapi2DbField('clz', 'uuid', 'string', 'desc')
    assert.partialDeepStrictEqual(actual2, {
      name: 'uuid',
      type: 'string',
      isRef: false,
      isSeparateTable: false,
      throughTableName: null,
      sequelizeDef: { type: UUID_TYPE, primaryKey: true },
    })
  })

  void test('prepareNonRefRecords builds reusable writes and persistNonRefRecordsToDB keeps its API', async function () {
    const clazz = createClass('clz', {
      uuid: { name: 'uuid', type: 'string' },
      name_label: { name: 'name_label', type: 'string' },
    })
    clazz.convertNonRefFieldsToDbModel()
    const records = [{ uuid: 'uuid-1', name_label: 'name' }]
    const prepared = clazz.prepareNonRefRecords(records)

    assert.match(prepared.sql, /INSERT INTO "schema"\."clz"/)
    assert.deepStrictEqual(prepared.bind, [['uuid-1'], ['name']])

    const queries = []
    const references = await clazz.persistNonRefRecordsToDB({ query: async (...query) => queries.push(query) }, records)

    assert.deepStrictEqual(queries, [[prepared.sql, prepared.bind]])
    assert.deepStrictEqual(references, new Set())
  })

  void test('collectRefsFromRecords returns a new Set and appends to a supplied Set', function () {
    const source = createClass('clz', {
      reference: { name: 'reference', type: 'cls ref' },
      references: { name: 'references', type: 'cls ref set' },
    })
    source.convertRefFieldsToDBModel({ cls: createClass('cls') })
    const records = [
      { reference: 'ref-1', references: ['ref-2', 'ref-1'] },
      { reference: 'ref-1', references: ['ref-3'] },
    ]

    const collected = source.collectRefsFromRecords(records)
    const collectedAgain = source.collectRefsFromRecords(records)
    assert.deepStrictEqual(collected, new Set(['ref-1', 'ref-2', 'ref-3']))
    assert.notStrictEqual(collected, collectedAgain)

    const collector = new Set(['existing-ref', 'ref-2'])
    assert.strictEqual(source.collectRefsFromRecords(records, collector), collector)
    assert.deepStrictEqual(collector, new Set(['existing-ref', 'ref-1', 'ref-2', 'ref-3']))
  })

  void test('xapi2DbField returns undefined and logs an error for an unsupported field type', function () {
    const actual = xapi2DbField('clz', 'field', 'unsupported', 'desc')
    assert.strictEqual(actual, undefined)
  })

  void test('convertNonRefFieldsToDbModel handles unsupported field types by skipping them', function () {
    const clazz = {
      name: 'clz',
      description: 'desc',
      fields: {
        uuid: { name: 'uuid', type: 'string', description: 'uuid' },
        supported: { name: 'supported', type: 'string', description: 'supported' },
        unsupported: { name: 'unsupported', type: 'unsupported', description: 'unsupported' },
      },
    }
    const xdClazz = new XapiDBClass(clazz, 'schema')
    xdClazz.convertNonRefFieldsToDbModel()

    assert.ok(xdClazz.fields.find(f => f.name === 'uuid'))
    assert.ok(xdClazz.fields.find(f => f.name === 'supported'))
    assert.strictEqual(
      xdClazz.fields.find(f => f.name === 'unsupported'),
      undefined
    )

    assert.strictEqual(xdClazz.fields.length, 2)
    assert.strictEqual(xdClazz.nonRefFields.length, 2)
  })

  void test('convertRefFieldsToDBModel adds converted reference fields', function () {
    const clazz = new XapiDBClass(
      { name: 'clz', fields: { field: { name: 'field', type: 'cls ref', description: 'desc' } } },
      'schema'
    )
    const target = new XapiDBClass({ name: 'cls', fields: {} }, 'schema')

    clazz.convertRefFieldsToDBModel({ cls: target })

    assert.strictEqual(clazz.fields.length, 1)
    assert.strictEqual(clazz.refFields.length, 1)
    assert.strictEqual(clazz.fields[0], clazz.refFields[0])
    assert.strictEqual(clazz.refFields[0].name, 'field')
  })

  void test('convertRefFieldsToDBModel rejects a reference to an unknown class', function () {
    const clazz = new XapiDBClass(
      { name: 'clz', fields: { field: { name: 'field', type: 'missing ref', description: 'desc' } } },
      'schema'
    )

    assert.throws(() => clazz.convertRefFieldsToDBModel({}), {
      message: 'ref field clz.field (missing ref) points to unknown class missing',
    })
    assert.deepStrictEqual(clazz.fields, [])
    assert.deepStrictEqual(clazz.refFields, [])
  })

  void test('xapi2DbRefField can transform a direct ref field', function () {
    const { source: xdClazz, target: xdCls } = createClassesWithUuid()
    const actual2 = xapi2DbRefField(xdClazz, 'field', 'cls ref', 'desc', { cls: xdCls })
    assert.partialDeepStrictEqual(actual2, {
      name: 'field',
      type: 'cls ref',
      isRef: true,
      isSeparateTable: false,
      sequelizeDef: {
        type: UUID_TYPE,
        references: { model: 'cls', key: 'uuid' },
        onUpdate: 'CASCADE',
        onDelete: 'SET NULL',
      },
    })
  })

  void test('getSplitDDL builds references for main and through-table columns', function () {
    const source = createClass('source', {
      uuid: { name: 'uuid', type: 'string', description: 'uuid' },
      name: { name: 'name', type: 'string', description: 'name' },
      reference: { name: 'reference', type: 'target ref', description: 'reference' },
      entries: { name: 'entries', type: '(target ref -> int) map', description: 'entries' },
    })
    const target = createClass('target', {
      uuid: { name: 'uuid', type: 'string', description: 'uuid' },
    })
    source.convertNonRefFieldsToDbModel()
    source.convertRefFieldsToDBModel({ target })

    const { mainTableDDL, throughTablesDDL } = source.getSplitDDL()

    assert.ok(mainTableDDL[0].includes('"name"'))
    assert.ok(throughTablesDDL.some(ddl => ddl.includes('"value"')))
    for (const [column, reference, table] of [
      ['reference', '"schema"."target"("uuid") ON UPDATE CASCADE ON DELETE SET NULL', 'ALTER TABLE "schema"."source"'],
      ['key', '"schema"."target"("uuid") ON UPDATE CASCADE ON DELETE CASCADE'],
      ['owner', '"schema"."source"("uuid") ON UPDATE CASCADE ON DELETE CASCADE'],
    ]) {
      const fragments = [
        ...(table === undefined ? [] : [table]),
        `ADD COLUMN IF NOT EXISTS "${column}"`,
        `REFERENCES ${reference}`,
      ]
      assert.ok(
        throughTablesDDL.some(ddl => fragments.every(fragment => ddl.includes(fragment))),
        `Expected DDL containing ${fragments.join(', ')}`
      )
    }
  })

  for (const [name, type] of [
    ['Set', 'cls ref set'],
    ['Map key', '(cls ref -> int) map'],
    ['Map value', '(int -> cls ref) map'],
  ]) {
    void test(`xapi2DbRefField can transform a ${name} ref field`, function () {
      const { source: xdClazz, target: xdCls } = createClassesWithUuid()

      const actual2 = xapi2DbRefField(xdClazz, 'field', type, 'desc', { cls: xdCls })
      assert.partialDeepStrictEqual(actual2, {
        name: 'field',
        type,
        isRef: true,
        isSeparateTable: true,
        sequelizeDef: null,
      })
    })
  }

  void test('xapi2DbRefField rejects Map key and value ref field', function () {
    const clazz = createClass('clz')
    assert.throws(() => xapi2DbRefField(clazz, 'field', '(keyCls ref -> valueCls ref) map', 'desc', {}), {
      message: 'isStorableRef was true but no supported set or map type found for (keyCls ref -> valueCls ref) map',
    })
  })

  void test('reference map db2Xapi handles nullish values and filters unresolved keys', function () {
    const clazz = createClass('clz')
    const field = xapi2DbRefField(clazz, 'field', '(cls ref -> string) map', 'desc', {})
    const refConverter = ref => (ref === 'missing' ? null : `converted:${ref}`)

    assert.deepStrictEqual(field.db2Xapi(null, refConverter), {})
    assert.deepStrictEqual(field.db2Xapi(undefined, refConverter), {})
    assert.deepStrictEqual(field.db2Xapi({}, refConverter), {})
    assert.deepStrictEqual(field.db2Xapi({ valid: 'value', missing: 'ignored' }, refConverter), {
      'converted:valid': 'value',
    })
  })

  void test('reference map db2Xapi converts reference values', function () {
    const clazz = createClass('clz')
    const field = xapi2DbRefField(clazz, 'field', '(string -> cls ref) map', 'desc', {})

    assert.deepStrictEqual(
      field.db2Xapi({ key: 'ref', '': 'ignored' }, ref => `converted:${ref}`),
      {
        key: 'converted:ref',
      }
    )
  })

  void test('rows2Columns transforms rows to columns', function () {
    const records = [
      { f1: 'v1', f2: 10 },
      { f1: 'v2', f2: 11 },
    ]
    const expected = { f1: ['v1', 'v2'], f2: [10, 11] }
    const actual = rows2Columns(records)
    assert.deepStrictEqual(actual, expected)
  })

  void test('rows2Columns supports projection via columnList', function () {
    const records = [
      { f1: 'v1', f2: 10 },
      { f1: 'v2', f2: 11 },
    ]
    const expected = { f1: ['v1', 'v2'] }
    const actual = rows2Columns(records, ['f1'])
    assert.deepStrictEqual(actual, expected)
  })

  void test('rows2Columns uses defaultValuesRecord for missing values', function () {
    const records = [{ f1: 'v1' }, { f2: 11 }]
    const columnList = ['f1', 'f2']
    const defaultValuesRecord = { f1: 'defF1', f2: 'defF2' }
    const expected = { f1: ['v1', 'defF1'], f2: ['defF2', 11] }
    const actual = rows2Columns(records, columnList, defaultValuesRecord)
    assert.deepStrictEqual(actual, expected)
  })

  void test('rows2Columns handles missing values with undefined if no default provided', function () {
    const records = [{ f1: 'v1' }, { f2: 11 }]
    const expected = { f1: ['v1', undefined], f2: [undefined, 11] }
    const actual = rows2Columns(records)
    assert.deepStrictEqual(actual, expected)
  })
})
