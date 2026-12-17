import { formatAlarmValue } from '@core/utils/alarm.util.ts'

const formatters = {
  formatPercent: (ratio: number) => `${ratio * 100}%`,
  formatNumber: (value: number) => String(value),
}

describe('formatAlarmValue', () => {
  it('formats ratios as percentages', () => {
    expect(formatAlarmValue('ratio', 0.95, formatters)).toBe('95%')
  })

  it('does not cap ratios above 1', () => {
    expect(formatAlarmValue('ratio', 1.5, formatters)).toBe('150%')
  })

  it('formats bytes per second', () => {
    expect(formatAlarmValue('B/s', 2048, formatters)).toBe('2 KiB/s')
  })

  it('formats KiB as a size', () => {
    expect(formatAlarmValue('KiB', 1024, formatters)).toBe('1 MiB')
  })

  it('formats MiB per second', () => {
    expect(formatAlarmValue('MiB/s', 1.5, formatters)).toBe('1.5 MiB/s')
  })

  it('shows the raw value when the unit is unknown', () => {
    expect(formatAlarmValue(undefined, 3.5, formatters)).toBe('3.5')
  })

  it('is undefined for non finite values', () => {
    expect(formatAlarmValue('ratio', NaN, formatters)).toBeUndefined()
    expect(formatAlarmValue('B/s', Infinity, formatters)).toBeUndefined()
  })
})
