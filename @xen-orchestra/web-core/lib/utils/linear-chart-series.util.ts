import type { LinearChartData, LinearChartLineType, SampleValues, SamplesWindow } from '@core/types/chart.ts'

export function getSampleTimestamps({ endTimestamp, interval }: SamplesWindow, count: number): number[] {
  const startTimestamp = endTimestamp - interval * (count - 1)

  return Array.from({ length: count }, (_, index) => (startTimestamp + index * interval) * 1000)
}

export function toLinearChartSeries(
  window: SamplesWindow,
  label: string,
  values: SampleValues
): LinearChartData[number] {
  const timestamps = getSampleTimestamps(window, values.length)

  return {
    label,
    data: values.map((value, index) => ({ timestamp: timestamps[index], value })),
  }
}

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
