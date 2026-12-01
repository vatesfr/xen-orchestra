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

// Index-wise sum of several sample lists ending at the same time, so aligned on their last sample.
// An index without any sample stays `null` instead of `0`
export function sumSamples(valuesList: SampleValues[]): SampleValues {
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

  return Array.from({ length }, (_, index) => (counts[index] === 0 ? null : sums[index]))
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
