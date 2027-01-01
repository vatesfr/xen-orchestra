import { strict as assert } from 'node:assert'
import { describe, it } from 'node:test'

import { captureLogs, createCaptureTransport } from '@xen-orchestra/log/capture'
import { configure } from '@xen-orchestra/log/configure'

import XapiStats from './xapi-stats.mjs'

configure(createCaptureTransport())

const SR_UUID = '0123abcd-0000-0000-0000-000000000000'
const SR_SHORT_UUID = '0123abcd'

const hostOffline = host => Object.assign(new Error(`HOST_OFFLINE(${host.$ref})`), { code: 'HOST_OFFLINE' })

// fake pool of 3 hosts connected to the same SR
//
// - `offline`: hosts which cannot be reached by the pool master
// - `unreachable`: hosts whose RRDs cannot be fetched
function makeXapi({ offline = [], unreachable = [] } = {}) {
  const hosts = ['h1', 'h2', 'h3'].map(uuid => ({ uuid, $ref: `OpaqueRef:${uuid}`, name_label: `host ${uuid}` }))
  const objects = { sr: { uuid: SR_UUID, $PBDs: hosts.map(host => ({ host: host.$ref })) } }
  hosts.forEach(host => {
    objects[host.$ref] = host
  })

  return {
    getObject: id => objects[id],
    async call(method, ref) {
      assert.equal(method, 'host.get_servertime')
      if (offline.includes(objects[ref].uuid)) {
        throw hostOffline(objects[ref])
      }
      // XAPI format: 20261225T10:03:05Z
      return new Date().toISOString().replace(/-|\.\d+/g, '')
    },
    async getResource(path, { host, query }) {
      assert.equal(path, '/rrd_updates')
      if (unreachable.includes(host.uuid)) {
        throw Object.assign(new Error('connect EHOSTUNREACH'), { code: 'EHOSTUNREACH' })
      }
      const end = Math.floor(Date.now() / 1e3)
      const legend = ['iops_read', 'iops_write', 'read_latency', 'iowait'].map(
        metric => `AVERAGE:host:${host.uuid}:${metric}_${SR_SHORT_UUID}`
      )
      const json = {
        meta: { step: query.interval, end, legend },
        data: [
          { t: end, values: [20, 5, 3e3, 0.5] },
          { t: end - query.interval, values: [10, 5, 1e3, 0.25] },
        ],
      }
      return { body: { text: async () => JSON.stringify(json) } }
    },
  }
}

describe('XapiStats#getSrStats()', () => {
  it('combines the stats of all the hosts', async () => {
    const { interval, stats } = await new XapiStats().getSrStats(makeXapi(), 'sr', 'seconds')

    assert.equal(interval, 5)
    assert.deepEqual(stats.iops, { r: [30, 60], w: [15, 15] })
    assert.deepEqual(stats.latency.r, [1, 3])
    assert.deepEqual(Object.keys(stats.iowait).sort(), ['host h1', 'host h2', 'host h3'])
  })

  // when the clock offset of the host is cached, the failure comes from the RRD request
  for (const failure of ['offline', 'unreachable']) {
    it(`ignores an ${failure} host and logs a warning`, async () => {
      const logs = []
      const xapi = makeXapi({ [failure]: ['h1'] })
      const { interval, endTimestamp, stats } = await captureLogs(
        log => logs.push(log),
        () => new XapiStats().getSrStats(xapi, 'sr', 'seconds')
      )

      assert.equal(interval, 5)
      assert(Number.isInteger(endTimestamp))
      assert.deepEqual(stats.iops, { r: [20, 40], w: [10, 10] })
      assert.deepEqual(stats.latency.r, [1, 3])
      assert.deepEqual(Object.keys(stats.iowait).sort(), ['host h2', 'host h3'])
      assert.equal(logs.length, 1)
      assert.equal(logs[0].namespace, 'xo:xapi-stats')
      assert.equal(logs[0].data.sr, SR_UUID)
      assert.equal(logs[0].data.host, 'OpaqueRef:h1')
      assert(logs[0].data.error instanceof Error)
    })
  }

  it('throws when no host can be reached', async () => {
    const xapi = makeXapi({ offline: ['h1', 'h2', 'h3'] })

    await assert.rejects(new XapiStats().getSrStats(xapi, 'sr', 'seconds'), { code: 'HOST_OFFLINE' })
  })
})
