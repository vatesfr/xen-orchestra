import type { RawObjectType, XenApiMessage } from '@/libs/xen-api/xen-api.types.ts'
import type { XenApiAlarm, XenApiAlarmType } from '@/types/xen-api.ts'
import { ALARM_UNIT, type AlarmUnit, SR_IO_THROUGHPUT_ALARM_PREFIX } from '@vates/types'

const isKnownAlarmName = (name: string): name is keyof typeof ALARM_UNIT => Object.hasOwn(ALARM_UNIT, name)

// SR IO throughput alarms are named `sr_io_throughput_total_<first 8 chars of SR UUID>`
const toAlarmType = (name: string | undefined): XenApiAlarmType => {
  if (name === undefined) {
    return 'unknown'
  }

  if (name.startsWith(SR_IO_THROUGHPUT_ALARM_PREFIX)) {
    return 'sr_io_throughput_total_per_host'
  }

  return isKnownAlarmName(name) ? name : 'unknown'
}

const getAlarmUnit = (name: string | undefined): AlarmUnit | undefined => {
  if (name === undefined) {
    return undefined
  }

  if (name.startsWith(SR_IO_THROUGHPUT_ALARM_PREFIX)) {
    return 'MiB/s'
  }

  return isKnownAlarmName(name) ? ALARM_UNIT[name] : undefined
}

const parseXml = (xml: string) => {
  const parser = new DOMParser()
  const dom = parser.parseFromString(xml, 'text/xml')

  if (dom.querySelector('parsererror') !== null) {
    return {}
  }

  const variable = dom.querySelector('variable')

  const type = variable?.querySelector('name')?.getAttribute('value') ?? undefined

  const triggerLevel = variable?.querySelector('alarm_trigger_level')?.getAttribute('value')

  return {
    type,
    triggerLevel,
  }
}

// body is a string in the following form:
// ```
// value: 0.960224
// config:
// <variable>
//     <name value="mem_usage"/>
//     <alarm_trigger_level value="0.95"/>
//     <... />
// </variable>
// ```
export const parseAlarmBody = (
  body: string
): { level: number; type: XenApiAlarmType; triggerLevel: number; unit: AlarmUnit | undefined } => {
  const lines = body.split('\n')
  const level = parseFloat(lines[0].split(':')[1].trim())

  const document = parseXml(lines.slice(2).join('\n'))

  return {
    level: isNaN(level) ? 0 : level,
    type: toAlarmType(document.type),
    unit: getAlarmUnit(document.type),
    triggerLevel: parseFloat(document.triggerLevel ?? '0'),
  }
}

export const messageToAlarm = <RelationType extends RawObjectType>(
  message: XenApiMessage<RelationType> | undefined
): XenApiAlarm<RelationType> | undefined => {
  if (message === undefined || message.name !== 'ALARM') {
    return
  }

  return {
    ...message,
    ...parseAlarmBody(message.body),
  }
}

export const messagesToAlarms = (messages: XenApiMessage<any>[]) => {
  return messages.reduce((acc, message) => {
    const alarm = messageToAlarm(message)

    if (alarm !== undefined) {
      acc.push(alarm)
    }

    return acc
  }, [] as XenApiAlarm<any>[])
}
