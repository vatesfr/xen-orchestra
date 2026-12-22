import { toCssTargetScale } from '@core/utils/target-scale.util.ts'

describe('toCssTargetScale', () => {
  it('scales both axes with a single number', () => {
    expect(toCssTargetScale(1.5)).toBe('scale(1.5)')
  })

  it('scales each axis separately', () => {
    expect(toCssTargetScale({ x: 2.5, y: 2 })).toBe('scale(2.5, 2)')
  })
})
