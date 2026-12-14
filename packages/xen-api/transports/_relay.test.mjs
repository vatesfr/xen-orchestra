import assert from 'node:assert/strict'
import { once } from 'node:events'
import { test } from 'node:test'
import WebSocket, { WebSocketServer } from 'ws'

import { Channel, diff, getAllRecordsClass, legendHash, patch } from './_relay.mjs'

// what the other side receives
const overTheWire = value => JSON.parse(JSON.stringify(value))

function assertRoundTrip(prev, next) {
  const frozen = JSON.stringify(prev)
  const p = diff(prev, next)
  if (p === undefined) {
    assert.deepEqual(prev, next)
  } else {
    assert.deepEqual(patch(prev, overTheWire(p)), next)
  }
  assert.equal(JSON.stringify(prev), frozen, 'the previous record must not be mutated')
  return p
}

test('diff/patch', async t => {
  await t.test('identical records produce no patch', () => {
    assert.equal(diff({ a: 1, b: { c: [1, { d: 2 }] } }, { a: 1, b: { c: [1, { d: 2 }] } }), undefined)
  })

  await t.test('only what changed is in the patch', () => {
    const prev = { uuid: 'x', other_config: { a: '1', b: '2' }, tags: ['t'] }
    const next = { uuid: 'x', other_config: { a: '1', b: '3' }, tags: ['t'] }
    assert.deepEqual(assertRoundTrip(prev, next), { s: { other_config: { $p: { s: { b: '3' } } } } })
  })

  await t.test('round trips', () => {
    for (const [prev, next] of [
      [{ a: 1 }, { a: 2 }],
      [{ a: 1, b: 2 }, { b: 2 }],
      [{}, { a: { $p: 1 } }],
      [{ a: { x: 1 } }, { a: { $p: { s: {} } } }],
      [{ a: { $v: 1 } }, { a: { $v: 2, $p: 3 } }],
      [{ a: [1, 2] }, { a: [1, 2, 3] }],
      [{ a: [1] }, { a: { 0: 1 } }],
      [{ a: { x: { y: { z: 1 } } } }, { a: { x: { y: { z: 2, w: null } } } }],
      [{ a: null }, { a: {} }],
      [{ a: {} }, { a: null }],
      [{ a: 'x' }, { a: { $v: 'x' } }],
      [{ a: { b: 1 } }, { a: {} }],
      [{ a: 0 }, { a: false }],
      [{ a: [{ x: 1 }] }, { a: [{ x: 2 }] }],
      [{ a: { b: { c: 1 } } }, { a: { b: 'c' } }],
    ]) {
      assertRoundTrip(prev, next)
    }
  })

  await t.test('random records', () => {
    // deterministic pseudo random generator
    let seed = 42
    const random = n => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) % n
    const value = depth => {
      const kind = random(depth > 2 ? 4 : 6)
      if (kind === 0) return random(3)
      if (kind === 1) return ['', 'a', '$p', '$v'][random(4)]
      if (kind === 2) return null
      if (kind === 3) return random(2) === 0
      if (kind === 4) return Array.from({ length: random(3) }, () => value(depth + 1))
      const object = {}
      for (let i = random(4); i > 0; --i) {
        object[['a', 'b', 'c', '$p', '$v', 's', 'd'][random(7)]] = value(depth + 1)
      }
      return object
    }
    const record = () => {
      const object = {}
      for (let i = random(5); i > 0; --i) {
        object['k' + random(4)] = value(0)
      }
      return object
    }
    for (let i = 0; i < 5e3; ++i) {
      assertRoundTrip(record(), record())
    }
  })
})

test('getAllRecordsClass', () => {
  assert.equal(getAllRecordsClass('VM.get_all_records'), 'vm')
  assert.equal(getAllRecordsClass('VM.get_record'), undefined)
  assert.equal(getAllRecordsClass('event.from'), undefined)
})

test('legendHash', () => {
  assert.equal(legendHash(['a', 'b']), legendHash(['a', 'b']))
  assert.notEqual(legendHash(['a', 'b']), legendHash(['b', 'a']))
  assert.notEqual(legendHash(['ab']), legendHash(['a', 'b']))
})

test('Channel', async t => {
  const server = new WebSocketServer({ port: 0, host: '127.0.0.1' })
  await once(server, 'listening')
  t.after(() => server.close())

  async function createPair(opts) {
    const client = new WebSocket(`ws://127.0.0.1:${server.address().port}`)
    const [serverSide] = await once(server, 'connection')
    await once(client, 'open')
    const received = []
    let wake
    const receiver = new Channel(serverSide, {
      ...opts,
      onMessage: message => {
        received.push(message)
        wake?.()
      },
      onError: assert.fail,
    })
    const sender = new Channel(client, { ...opts, onMessage: assert.fail, onError: assert.fail })
    t.after(() => {
      sender.close()
      receiver.close()
      client.terminate()
    })
    const waitFor = async n => {
      while (received.length < n) {
        await new Promise(resolve => {
          wake = resolve
        })
      }
      return received
    }
    return { receiver, sender, waitFor }
  }

  await t.test('messages arrive complete and in order', async () => {
    const { sender, waitFor } = await createPair({})
    const messages = [[0, 1, 'a'], [1, { b: [null, true, 'é'] }], [2]]
    messages.forEach(message => sender.send(message))
    assert.deepEqual(await waitFor(3), messages)
  })

  await t.test('a message much bigger than a frame', async () => {
    const { sender, waitFor } = await createPair({ level: 1 })
    // incompressible, so that it crosses the WebSocket in many pieces
    let seed = 1
    const big = Array.from({ length: 300e3 }, () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff))
    sender.send([0, big])
    sender.send([1])
    assert.deepEqual(await waitFor(2), [[0, big], [1]])
  })

  await t.test('what was already sent costs almost nothing', async () => {
    const { sender, waitFor } = await createPair({})
    const record = { uuid: '7f6c2b9a-5d0e-4c1b-9d55-1c7f0a5e9b11', name_label: 'a record', other_config: { a: 'b' } }
    sender.send([0, record])
    await waitFor(1)
    const first = sender.sentWire
    sender.send([0, record])
    await waitFor(2)
    assert.ok(sender.sentWire - first < first / 2, `${sender.sentWire - first} < ${first} / 2`)
    assert.equal(sender.sentRaw, 2 * JSON.stringify([0, record]).length)
  })
})
