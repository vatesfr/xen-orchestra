import { noSuchObject } from 'xo-common/api-errors.js'
import { ALARM_UNIT, AlarmUnit, SR_IO_THROUGHPUT_ALARM_PREFIX, XapiXoRecord, XoAlarm, XoMessage } from '@vates/types'
import { RestApi } from '../rest-api/rest-api.mjs'
import { BASE_URL, safeParseComplexMatcher } from '../helpers/utils.helper.mjs'

// E.g: 'value: 0.600000\nconfig:\n<variable>\n<name value="cpu_usage"/>\n<alarm_trigger_level value="0.4"/>\n<alarm_trigger_period value ="60"/>\n</variable>';
// XAPI formats the value with Python's `%f`: `0.000012`, `inf`, `-inf` or `nan`
const ALARM_BODY_REGEX = /^value:\s*(\S+)\s*config:\s*<variable>\s*<name value="(.*?)"/
const ALARM_NAMES = ['ALARM', 'BOND_STATUS_CHANGED', 'MULTIPATH_PERIODIC_ALERT']
export const RAW_ALARM_FILTER = `name:|(${ALARM_NAMES.join(' ')})`
export const alarmPredicate = safeParseComplexMatcher(RAW_ALARM_FILTER).createPredicate()

function getAlarmUnit(name: string): AlarmUnit | undefined {
  if (name.startsWith(SR_IO_THROUGHPUT_ALARM_PREFIX)) {
    return 'MiB/s'
  }

  return ALARM_UNIT[name as keyof typeof ALARM_UNIT]
}

export class AlarmService {
  #restApi: RestApi

  constructor(restApi: RestApi) {
    this.#restApi = restApi
  }

  isAlarm(maybeAlarm: XoMessage) {
    return alarmPredicate(maybeAlarm)
  }

  parseAlarm({ $object, body, time, ...alarm }: XoMessage): XoAlarm {
    let object: XapiXoRecord | { type: 'unknown'; uuid: XapiXoRecord['uuid'] }
    try {
      object = this.#restApi.getObject<XapiXoRecord>($object)
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
    } catch (err) {
      object = {
        type: 'unknown',
        uuid: $object,
      }
    }

    let href: string | undefined
    if (object.type !== 'unknown') {
      href = `${BASE_URL}/${object.type.toLowerCase() + 's'}/${object.uuid}`
    }

    const [, value, name] = body.match(ALARM_BODY_REGEX) ?? []
    return {
      ...alarm,
      body: {
        value, // raw XAPI value, kept as a string because inf, -inf and nan are not valid JSON numbers
        name: name ?? body, // for 'BOND_STATUS_CHANGED' and 'MULTIPATH_PERIODIC_ALERT', body is a non-xml string. ("body": "The status of the eth0+eth1 bond is: 1/2 up")
        unit: name === undefined ? undefined : getAlarmUnit(name),
      },
      object: {
        type: object.type,
        uuid: object.uuid,
        href,
      },
      time: time * 1000,
    }
  }

  getAlarms({ filter, limit = Infinity }: { filter?: string | ((obj: XoAlarm) => boolean); limit?: number } = {}) {
    const rawAlarms = this.#restApi.getObjectsByType<XoMessage>('message', {
      filter: alarmPredicate,
    })

    let userFilter: (obj: XoAlarm) => boolean = () => true
    if (filter !== undefined) {
      userFilter = typeof filter === 'string' ? safeParseComplexMatcher(filter).createPredicate() : filter
    }
    const alarms: Record<XoAlarm['id'], XoAlarm> = {}
    for (const id in rawAlarms) {
      if (limit === 0) {
        break
      }
      const alarm = this.parseAlarm(rawAlarms[id])
      if (userFilter(alarm)) {
        alarms[id] = alarm
        limit--
      }
    }
    return alarms
  }

  getAlarm(id: XoMessage['id']): XoAlarm {
    const maybeAlarm = this.#restApi.getObject<XoMessage>(id, 'message')

    if (!this.isAlarm(maybeAlarm)) {
      throw noSuchObject(id, 'alarm')
    }

    return this.parseAlarm(maybeAlarm)
  }
}
