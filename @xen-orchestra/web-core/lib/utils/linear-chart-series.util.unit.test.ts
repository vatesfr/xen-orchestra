import {
  averageSamples,
  getLinearChartLineType,
  getMaxSample,
  roundUpToMagnitude,
  subtractSamples,
  sumSamples,
  toLinearChartSeries,
} from '@core/utils/linear-chart-series.util.ts'

const window = { endTimestamp: 1000, interval: 5 }

describe('toLinearChartSeries', () => {
  it('ends with the window end and steps by its interval, in milliseconds', () => {
    expect(toLinearChartSeries(window, 'CPU 0', [1, 2, 3]).data.map(point => point.timestamp)).toEqual([
      990_000, 995_000, 1_000_000,
    ])
  })

  it('pairs each sample with its timestamp and keeps missing samples as null', () => {
    expect(toLinearChartSeries(window, 'CPU 0', [1, null])).toEqual({
      label: 'CPU 0',
      data: [
        { timestamp: 995_000, value: 1 },
        { timestamp: 1_000_000, value: null },
      ],
    })
  })
})

describe('sumSamples', () => {
  it('sums the samples index by index', () => {
    expect(
      sumSamples([
        [1, 2],
        [10, 20],
      ])
    ).toEqual([11, 22])
  })

  it('aligns the lists on their last sample, as they end at the same time', () => {
    expect(
      sumSamples([
        [1, 2, 3],
        [20, 30],
      ])
    ).toEqual([1, 22, 33])
  })

  it('ignores missing samples, and is null where every sample is missing', () => {
    expect(
      sumSamples([
        [1, null],
        [2, null],
      ])
    ).toEqual([3, null])
    expect(
      sumSamples([
        [1, null],
        [null, 4],
      ])
    ).toEqual([1, 4])
  })

  it('is empty without lists', () => {
    expect(sumSamples([])).toEqual([])
  })
})

describe('averageSamples', () => {
  it('averages the samples there are at each index, aligned on their last sample', () => {
    expect(
      averageSamples([
        [1, 2, 3],
        [20, 30],
      ])
    ).toEqual([1, 11, 16.5])
  })

  it('ignores missing samples, and is null where every sample is missing', () => {
    expect(
      averageSamples([
        [10, null],
        [null, null],
      ])
    ).toEqual([10, null])
  })
})

describe('subtractSamples', () => {
  it('subtracts index by index, and is null where a sample is missing', () => {
    expect(subtractSamples([10, 20, null], [1, null, 3])).toEqual([9, null, null])
  })
})

describe('getMaxSample', () => {
  it('is the highest sample, or 0 without samples', () => {
    expect(getMaxSample([3, null, 7])).toBe(7)
    expect(getMaxSample(undefined)).toBe(0)
  })
})

describe('roundUpToMagnitude', () => {
  it.each([
    [1234, 2000],
    [2000, 2000],
    [0.37, 0.4],
    [7, 7],
    [0, 0],
  ])('rounds %d up to %d', (value, expected) => {
    expect(roundUpToMagnitude(value)).toBe(expected)
  })
})

describe('getLinearChartLineType', () => {
  it('rotates the line types, cycling back to the first one', () => {
    expect([0, 1, 2, 3, 4].map(getLinearChartLineType)).toEqual(['solid', 'dashed', 'dotted', 'solid', 'dashed'])
  })
})
