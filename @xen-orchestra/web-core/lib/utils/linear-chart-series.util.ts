import type { LinearChartData, LinearChartLineType } from '@core/types/chart.ts'

export type SampleValues = (number | null)[]

export type SamplesWindow = { endTimestamp: number; interval: number }

export function toLinearChartSeries(
  { endTimestamp, interval }: SamplesWindow,
  label: string,
  values: SampleValues
): LinearChartData[number] {
  const startTimestamp = endTimestamp - interval * (values.length - 1)

  return {
    label,
    data: values.map((value, index) => ({ timestamp: (startTimestamp + index * interval) * 1000, value })),
  }
}

// The lists end at the same time: only the samples covered by every list are kept, so that a list that
// started later can't turn the first samples into a partial sum or average
function reduceSamples(valuesList: SampleValues[]): { sums: Float64Array; counts: Uint32Array } {
  const length = valuesList.length === 0 ? 0 : Math.min(...valuesList.map(values => values.length))
  const sums = new Float64Array(length)
  const counts = new Uint32Array(length)

  for (const values of valuesList) {
    values.slice(values.length - length).forEach((value, index) => {
      if (value !== null) {
        sums[index] += value
        counts[index]++
      }
    })
  }

  return { sums, counts }
}

export function sumSamples(valuesList: SampleValues[]): SampleValues {
  const { sums, counts } = reduceSamples(valuesList)

  return Array.from(sums, (sum, index) => (counts[index] === 0 ? null : sum))
}

export function averageSamples(valuesList: SampleValues[]): SampleValues {
  const { sums, counts } = reduceSamples(valuesList)

  return Array.from(sums, (sum, index) => (counts[index] === 0 ? null : sum / counts[index]))
}

export function subtractSamples(minuends: SampleValues, subtrahends: SampleValues): SampleValues {
  return minuends.map((minuend, index) => {
    const subtrahend = subtrahends[index]

    return minuend === null || subtrahend === null || subtrahend === undefined ? null : minuend - subtrahend
  })
}

export function getMaxSample(values: SampleValues | undefined): number {
  return (values ?? []).reduce<number>((max, value) => Math.max(max, value ?? 0), 0)
}

const HEADROOM = 1.1

export function addHeadroom(value: number): number {
  return Number((value * HEADROOM).toPrecision(12))
}

const LINE_TYPES: LinearChartLineType[] = ['solid', 'dashed', 'dotted']

export function getLinearChartLineType(index: number): LinearChartLineType {
  return LINE_TYPES[index % LINE_TYPES.length]
}
