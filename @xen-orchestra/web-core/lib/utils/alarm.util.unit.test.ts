import { formatAlarmValue } from '@core/utils/alarm.util.ts'

const formatPercent = (ratio: number) => `${ratio * 100}%`

describe('formatAlarmValue', () => {
  it('formats ratios as percentages', () => {
    expect(formatAlarmValue('ratio', 0.95, formatPercent)).toBe('95%')
  })

  it('formats bytes per second', () => {
    expect(formatAlarmValue('B/s', 2048, formatPercent)).toBe('2 KiB/s')
  })

  it('formats KiB as a size', () => {
    expect(formatAlarmValue('KiB', 1024, formatPercent)).toBe('1 MiB')
  })

  it('formats MiB per second', () => {
    expect(formatAlarmValue('MiB/s', 1.5, formatPercent)).toBe('1.5 MiB/s')
  })

  it('is undefined for unknown units and non finite values', () => {
    expect(formatAlarmValue(undefined, 1, formatPercent)).toBeUndefined()
    expect(formatAlarmValue('ratio', NaN, formatPercent)).toBeUndefined()
  })
})
