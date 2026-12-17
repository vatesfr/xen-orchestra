import { destructSmartPattern } from '@/shared/utils/pattern.util.ts'

describe('destructSmartPattern', () => {
  it('reads the included and excluded values', () => {
    const pattern = { __and: [{ __or: ['pool-1'] }, { __not: { __or: ['pool-2'] } }] }

    expect(destructSmartPattern(pattern)).toEqual({ values: ['pool-1'], notValues: ['pool-2'] })
  })

  it('reads no excluded value when the pattern only includes', () => {
    expect(destructSmartPattern({ __or: ['pool-1'] })).toEqual({ values: ['pool-1'], notValues: [] })
  })

  it('reads no included value when the pattern only excludes', () => {
    expect(destructSmartPattern({ __not: { __or: ['pool-2'] } })).toEqual({ values: [], notValues: ['pool-2'] })
  })

  it('reads no value when the pattern is empty', () => {
    expect(destructSmartPattern({})).toEqual({ values: [], notValues: [] })
  })
})
