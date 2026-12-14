import { formatChartBytes } from '@core/utils/size.util.ts'

describe('formatChartBytes', () => {
  it('returns an empty string for a null value', () => {
    expect(formatChartBytes(null)).toBe('')
  })

  it('formats a byte value with its unit', () => {
    expect(formatChartBytes(1024)).toBe('1 KiB')
  })

  it('formats a sub-kibibyte value in bytes', () => {
    expect(formatChartBytes(512)).toBe('512 B')
  })
})
