import { strict as assert } from 'node:assert'
import { describe, it } from 'node:test'

import XapiStats, { mergeRrdUpdates } from './xapi-stats.mjs'

const legend = ['AVERAGE:host:h1:cpu0', 'AVERAGE:vm:v1:cpu0']
const row = (t, v = t) => ({ t: String(t), values: new Float32Array([v, v]) })
const rrd = (rows, { l = legend, step = 5 } = {}) => ({
  meta: {
    step: String(step),
    start: rows.at(-1)?.t,
    end: rows[0]?.t,
    rows: String(rows.length),
    columns: String(l.length),
    legend: l,
  },
  data: rows,
})

describe('mergeRrdUpdates()', () => {
  it('adds the new rows, prefers the updated version of the overlapping row and keeps the window', () => {
    const previous = rrd([row(20), row(15), row(10), row(5)])
    const update = rrd([row(30), row(25), row(20, 99)])
    const merged = mergeRrdUpdates(previous, update, 10)

    assert.deepEqual(
      merged.data.map(r => r.t),
      ['30', '25', '20', '15', '10']
    )
    assert.equal(merged.data[2].values[0], 99)
    assert.equal(merged.meta.start, '10')
    assert.equal(merged.meta.end, '30')
    assert.equal(merged.meta.rows, '5')
  })

  it('keeps the previous rows when there is nothing new', () => {
    // XAPI sends the time of its newest row even when there are none to return
    const update = rrd([])
    update.meta.end = '20'
    const merged = mergeRrdUpdates(rrd([row(20), row(15)]), update, 15)

    assert.deepEqual(
      merged.data.map(r => r.t),
      ['20', '15']
    )
    assert.equal(merged.meta.end, '20')
  })

  it('returns undefined when the columns changed', () => {
    // a VM stopped and another one started: same number of columns
    const update = rrd([row(25)], { l: [legend[0], 'AVERAGE:vm:v2:cpu0'] })

    assert.equal(mergeRrdUpdates(rrd([row(20), row(15)]), update, 15), undefined)
  })

  it('returns undefined when the step changed', () => {
    assert.equal(mergeRrdUpdates(rrd([row(20), row(15)]), rrd([row(60)], { step: 60 }), 15), undefined)
  })

  it('returns undefined when the host clock went backwards', () => {
    const previous = rrd([row(1000), row(995)])
    const update = rrd([])
    update.meta.end = '400'

    assert.equal(mergeRrdUpdates(previous, update, 900), undefined)
    assert.equal(mergeRrdUpdates(previous, rrd([row(405), row(400)]), 900), undefined)
  })
})

describe('XapiStats', () => {
  const host = { uuid: 'h1', $ref: 'OpaqueRef:h1' }

  // fake XAPI serving one RRD row every 5 s up to `now`, from `start` (inclusive)
  function makeXapi() {
    const requests = []
    const xapi = {
      now: 100,
      legend,
      // when set, returned instead of the RRD
      response: undefined,
      getResource(path, { query }) {
        requests.push(query.start)
        if (xapi.response !== undefined) {
          return xapi.response
        }
        const rows = []
        for (let t = xapi.now; t >= query.start; t -= 5) {
          rows.push({ t, values: [t, t] })
        }
        const json = rrd(rows, { l: xapi.legend })
        return Promise.resolve({ body: { text: () => Promise.resolve(JSON.stringify(json)) } })
      },
    }
    return { xapi, requests }
  }

  it('only fetches the rows added since the previous fetch', async () => {
    const stats = new XapiStats()
    const { xapi, requests } = makeXapi()

    const first = await stats._getJson(xapi, host, 50, 5)
    assert.equal(first.data.length, 11)

    xapi.now = 115
    const second = await stats._getJson(xapi, host, 65, 5)

    // the newest previous row and the one before are fetched again
    assert.deepEqual(requests, [50, 95])
    // same result as a full fetch of the window
    assert.deepEqual(
      second.data.map(r => Number(r.t)),
      [115, 110, 105, 100, 95, 90, 85, 80, 75, 70, 65]
    )
    assert.equal(Number(second.meta.end), 115)
  })

  it('fetches the whole window when the columns changed', async () => {
    const stats = new XapiStats()
    const { xapi, requests } = makeXapi()

    await stats._getJson(xapi, host, 50, 5)
    xapi.now = 115
    xapi.legend = [...legend, 'AVERAGE:vm:v2:cpu0']
    const second = await stats._getJson(xapi, host, 65, 5)

    assert.deepEqual(requests, [50, 95, 65])
    assert.equal(second.meta.legend.length, 3)
    assert.equal(second.data.length, 11)
  })

  it('fetches the whole window when it is not covered by the previous fetch', async () => {
    const stats = new XapiStats()
    const { xapi, requests } = makeXapi()

    await stats._getJson(xapi, host, 50, 5)

    // long after: nothing to reuse
    xapi.now = 1050
    const later = await stats._getJson(xapi, host, 1000, 5)
    assert.equal(later.data.length, 11)

    // clock change: the window went backwards
    const earlier = await stats._getJson(xapi, host, 900, 5)
    assert.equal(earlier.data.length, 31)

    assert.deepEqual(requests, [50, 1000, 900])
  })

  it('keeps the previous fetch for clients refreshing less often than the step', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] })
    const stats = new XapiStats()
    const { xapi, requests } = makeXapi()

    await stats._getJson(xapi, host, 50, 5)
    t.mock.timers.tick(30e3)
    xapi.now = 130
    await stats._getJson(xapi, host, 80, 5)

    assert.deepEqual(requests, [50, 95])
  })

  it('fetches the whole window after a failure, which does not affect a newer fetch', async () => {
    const stats = new XapiStats()
    const { xapi, requests } = makeXapi()
    await stats._getJson(xapi, host, 50, 5)

    // a failing fetch still in progress while a newer one succeeds
    let fail
    xapi.response = new Promise((resolve, reject) => (fail = reject))
    const failing = stats._getJson(xapi, host, 65, 5)
    xapi.response = undefined
    xapi.now = 120
    const newer = await stats._getJson(xapi, host, 70, 5)
    fail(new Error('timeout'))
    await assert.rejects(failing, { message: 'timeout' })

    // the newer one is still cached
    assert.equal(await stats._getJson(xapi, host, 72, 5), newer)
    assert.deepEqual(requests, [50, 95, 95])

    // a failed fetch is not reused
    xapi.response = Promise.reject(new Error('timeout'))
    await assert.rejects(stats._getJson(xapi, host, 80, 5), { message: 'timeout' })
    xapi.response = undefined
    await stats._getJson(xapi, host, 82, 5)
    assert.deepEqual(requests, [50, 95, 95, 115, 82])
  })
})
