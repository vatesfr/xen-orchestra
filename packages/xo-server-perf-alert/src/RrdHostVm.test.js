import { describe, it } from 'node:test'
import { strict as assert } from 'node:assert'

import { RrdHostVm } from './RrdHostVm.js'

const HOST_REF = 'OpaqueRef:host'

const xoHost = {
  _xapiRef: HOST_REF,
  id: 'host-uuid',
  PIFs: ['pif-uuid'],
  type: 'host',
  uuid: 'host-uuid',
}

const xapiHost = {
  $ref: HOST_REF,
  PIFs: ['OpaqueRef:pif'],
  uuid: 'host-uuid',
}

const rrd = {
  meta: { legend: ['AVERAGE:host:host-uuid:cpu_avg'] },
  data: [{ values: [0.9] }, { values: [0.7] }],
}

describe('RrdHostVm', () => {
  it('requests the stats of a host with its XAPI record', async () => {
    const requests = []
    const xapi = {
      call: async (method, ref) => {
        assert.equal(method, 'host.get_servertime')
        assert.equal(ref, HOST_REF)
        return '20260101T00:00:00Z'
      },
      getResource: async (pathname, options) => {
        requests.push({ pathname, ...options })
        return { body: { text: async () => JSON.stringify(rrd) } }
      },
    }
    const xo = {
      getXapi: () => xapi,
      getXapiObject: ({ _xapiRef }) => (_xapiRef === HOST_REF ? xapiHost : undefined),
      objects: { indexes: { type: { host: { [xoHost.id]: xoHost } } } },
    }
    const rule = { isTriggeredBy: value => value > 50, variableName: 'cpuUsage' }
    const rules = {
      getMaxPeriod: () => 60,
      getObjectAlerts: () => [rule],
      isObjectAffected: () => true,
    }

    const alarms = await new RrdHostVm(xo, rules).computeActiveAlarms()

    assert.equal(requests.length, 1)
    assert.equal(requests[0].pathname, '/rrd_updates')

    // the XO object has neither `$ref` nor PIF refs, which are necessary to select the address of the host
    assert.equal(requests[0].host, xapiHost)

    // the alarm still targets the XO object
    assert.equal(alarms.length, 1)
    assert.equal(alarms[0].target, xoHost)
    assert.equal(alarms[0].value, 80)
  })
})
