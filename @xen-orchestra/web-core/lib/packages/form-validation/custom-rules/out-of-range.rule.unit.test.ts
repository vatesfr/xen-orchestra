import { outOfRange } from '@core/packages/form-validation/custom-rules/out-of-range.rule.ts'

describe('outOfRange', () => {
  it.each([1, 5, 8])('accepts %i, within the range', value => {
    expect(outOfRange(1, 8).exec(value)).toBe(true)
  })

  it.each([0, 9])('rejects %i, outside the range', value => {
    expect(outOfRange(1, 8).exec(value)).toBe(false)
  })

  it.each([undefined, NaN])('ignores %s, which is not a number to compare', value => {
    expect(outOfRange(1, 8).exec(value)).toBe(true)
  })
})
