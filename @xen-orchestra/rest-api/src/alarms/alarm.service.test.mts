import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import type { XoMessage } from '@vates/types'

import { AlarmService } from './alarm.service.mjs'
import type { RestApi } from '../rest-api/rest-api.mjs'

const restApi = {
  getObject: () => {
    throw new Error('no such object')
  },
} as unknown as RestApi

const alarmService = new AlarmService(restApi)

function parseBody(body: string) {
  return alarmService.parseAlarm({
    $object: '8aa2fb4a-143e-c2bc-05d4-c68bbb101d41',
    body,
    name: 'ALARM',
    time: 1724862780,
  } as XoMessage).body
}

const perfmonBody = (value: string, name: string) =>
  `value: ${value}\nconfig:\n<variable>\n\t<name value="${name}"/>\n\t<alarm_trigger_level value="0.9"/>\n</variable>\n`

describe('AlarmService#parseAlarm', () => {
  it('returns the raw value of a ratio alarm', () => {
    assert.deepEqual(parseBody(perfmonBody('0.962104', 'mem_usage')), {
      value: '0.962104',
      name: 'mem_usage',
      unit: 'ratio',
    })
  })

  it('returns the unit of each kind of alarm', () => {
    assert.equal(parseBody(perfmonBody('2048.000000', 'network_usage')).unit, 'B/s')
    assert.equal(parseBody(perfmonBody('1024.000000', 'memory_free_kib')).unit, 'KiB')
    assert.equal(parseBody(perfmonBody('1.500000', 'sr_io_throughput_total_8aa2fb4a')).unit, 'MiB/s')
  })

  it('keeps non finite values as sent by XAPI', () => {
    assert.equal(parseBody(perfmonBody('inf', 'cpu_usage')).value, 'inf')
  })

  it('has no unit for unknown alarms', () => {
    assert.equal(parseBody(perfmonBody('3.000000', 'custom_metric')).unit, undefined)
  })

  it('keeps the body of non perfmon alarms as name', () => {
    assert.deepEqual(parseBody('The status of the eth0+eth1 bond is: 1/2 up'), {
      value: undefined,
      name: 'The status of the eth0+eth1 bond is: 1/2 up',
      unit: undefined,
    })
  })
})
