import type { LinearChartData } from '@core/types/chart.ts'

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

// Index-wise sums and counts of several sample lists ending at the same time, so aligned on their last sample
function reduceSamples(valuesList: SampleValues[]): { sums: Float64Array; counts: Uint32Array } {
  const length = Math.max(0, ...valuesList.map(values => values.length))
  const sums = new Float64Array(length)
  const counts = new Uint32Array(length)

  for (const values of valuesList) {
    const offset = length - values.length

    values.forEach((value, index) => {
      if (value !== null) {
        sums[offset + index] += value
        counts[offset + index]++
      }
    })
  }

  return { sums, counts }
}

// An index without any sample stays `null` instead of `0`
export function sumSamples(valuesList: SampleValues[]): SampleValues {
  const { sums, counts } = reduceSamples(valuesList)

  return Array.from(sums, (sum, index) => (counts[index] === 0 ? null : sum))
}

// Averages the samples there are at each index, so that a missing sample doesn't pull the average down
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

// Rounds up to the first digit of the value's order of magnitude (e.g. 1234 → 2000, 0.37 → 0.4)
export function roundUpToMagnitude(value: number): number {
  if (value <= 0) {
    return 0
  }

  const magnitude = 10 ** Math.floor(Math.log10(value))

  // `toPrecision` drops floating point noise (0.4000000000000001 → 0.4)
  return Number((Math.ceil(value / magnitude) * magnitude).toPrecision(12))
}

export type LinearChartLineType = 'solid' | 'dashed' | 'dotted'

const LINE_TYPES: LinearChartLineType[] = ['solid', 'dashed', 'dotted']

// Rotated along with the 4 series colours, so that two neighbouring series always differ in colour and line. As 4 and 3
// are coprime, the 12 combinations all come up before the first one repeats
export function getLinearChartLineType(index: number): LinearChartLineType {
  return LINE_TYPES[index % LINE_TYPES.length]
}
