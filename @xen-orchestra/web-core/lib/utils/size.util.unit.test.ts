import { bytesToSize, sizeToBytes } from '@core/utils/size.util.ts'
import { GIB, MIB, TIB } from '@core-test/byte-sizes.ts'

describe('sizeToBytes', () => {
  it.each([
    { unit: 'MiB', expected: 1.5 * MIB },
    { unit: 'GiB', expected: 1.5 * GIB },
    { unit: 'TiB', expected: 1.5 * TIB },
  ] as const)('converts 1.5 $unit to bytes', ({ unit, expected }) => {
    expect(sizeToBytes(1.5, unit)).toBe(expected)
  })

  it('rounds to a whole number of bytes', () => {
    expect(sizeToBytes(0.001, 'MiB')).toBe(1049)
  })
})

describe('bytesToSize', () => {
  it.each([
    { label: 'the largest unit giving at least 1', bytes: 1.5 * GIB, expected: { value: 1.5, unit: 'GiB' } },
    { label: 'the smallest unit below 1 of it', bytes: 0.5 * MIB, expected: { value: 0.5, unit: 'MiB' } },
    { label: 'the smallest unit for zero', bytes: 0, expected: { value: 0, unit: 'MiB' } },
    { label: 'the largest unit above 1024 of it', bytes: 2048 * TIB, expected: { value: 2048, unit: 'TiB' } },
    { label: 'the next unit once rounded to it', bytes: GIB - 1024, expected: { value: 1, unit: 'GiB' } },
  ])('picks $label', ({ bytes, expected }) => {
    expect(bytesToSize(bytes, ['MiB', 'GiB', 'TiB'])).toEqual(expected)
  })

  it('picks among the given units only, whatever their order', () => {
    expect(bytesToSize(1.5 * GIB, ['TiB', 'MiB'])).toEqual({ value: 1536, unit: 'MiB' })
  })

  it('rounds the value to two decimals', () => {
    expect(bytesToSize(1.234 * GIB, ['GiB'])).toEqual({ value: 1.23, unit: 'GiB' })
  })

  it('rounds a size under 0.005 of the smallest unit to zero', () => {
    expect(bytesToSize(0.004 * MIB, ['MiB', 'GiB', 'TiB'])).toEqual({ value: 0, unit: 'MiB' })
  })
})
