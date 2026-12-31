import { formatChartSpeed } from '@core/utils/speed.util.ts'

describe('formatChartSpeed', () => {
  it('formats a speed with one decimal at most', () => {
    expect(formatChartSpeed(182.44 * 1024 ** 2)).toBe('182.4 MiB/s')
  })

  it('leaves a missing value empty', () => {
    expect(formatChartSpeed(null)).toBe('')
  })
})
