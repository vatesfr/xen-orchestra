import { getUsageRatio } from '@core/utils/usage-ratio.util.ts'

describe('getUsageRatio', () => {
  it('is the used part of the total', () => {
    expect(getUsageRatio(25, 100)).toBe(0.25)
  })

  it('is 0 for an empty total', () => {
    expect(getUsageRatio(0, 0)).toBe(0)
  })
})
