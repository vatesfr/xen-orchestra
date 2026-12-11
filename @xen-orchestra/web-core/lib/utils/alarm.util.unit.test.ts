import { formatAlarmValue, getAlarmUnit } from '@core/utils/alarm.util.ts'

const formatPercent = (ratio: number) => `${ratio * 100}%`

describe('getAlarmUnit', () => {
  it('matches SR IO throughput alarms whatever the SR suffix', () => {
    expect(getAlarmUnit('sr_io_throughput_total_1a2b3c4d')).toBe('mib-per-second')
  })

  it('is undefined for unknown alarms', () => {
    expect(getAlarmUnit('foo')).toBeUndefined()
  })
})

describe('formatAlarmValue', () => {
  it('formats ratio alarms as percentages', () => {
    expect(formatAlarmValue('cpu_usage', 0.95, formatPercent)).toBe('95%')
  })

  it('formats bytes per second', () => {
    expect(formatAlarmValue('network_usage', 2048, formatPercent)).toBe('2 KiB/s')
  })

  it('formats KiB as a size', () => {
    expect(formatAlarmValue('memory_free_kib', 1024, formatPercent)).toBe('1 MiB')
  })

  it('formats MiB per second', () => {
    expect(formatAlarmValue('sr_io_throughput_total_1a2b3c4d', 1.5, formatPercent)).toBe('1.5 MiB/s')
  })

  it('is undefined for unknown alarms and non finite values', () => {
    expect(formatAlarmValue('foo', 1, formatPercent)).toBeUndefined()
    expect(formatAlarmValue('cpu_usage', NaN, formatPercent)).toBeUndefined()
  })
})
