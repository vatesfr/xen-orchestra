import { ONE_GB } from '@/shared/constants.ts'
import type { SampleValues, SamplesWindow } from '@core/types/chart.ts'
import { getMaxSample, getSampleTimestamps } from '@core/utils/linear-chart-series.util.ts'

export type ChartPoint = { timestamp: number; value: number }

export type PairedUsageSeries = [ChartPoint[], ChartPoint[]]

type StatValuesRecord = Record<string, SampleValues>

type CpuStats = SamplesWindow & { stats: { cpus?: StatValuesRecord } }

type MemorySamples = { memory?: SampleValues; memoryFree?: SampleValues }

type MemoryStats = SamplesWindow & { stats: MemorySamples }

type ChartMaxOptions = { step: number; fallback: number; headroom?: number }

export const RAM_CHART_MAX_FALLBACK = ONE_GB

export function sumAtIndex(records: StatValuesRecord | undefined, index: number): number {
  return Object.values(records ?? {}).reduce((sum, values) => sum + (values[index] ?? NaN), 0)
}

export function countSamples(records: StatValuesRecord | undefined): number {
  return Object.values(records ?? {})[0]?.length ?? 0
}

export function getUsedMemoryAtIndex(stats: MemorySamples, index: number): number {
  return (stats.memory?.[index] ?? NaN) - (stats.memoryFree?.[index] ?? NaN)
}

export function buildCpuUsageSeries(data: CpuStats | null): ChartPoint[] {
  const cpus = data?.stats.cpus

  if (!cpus) {
    return []
  }

  const cpuCount = Object.keys(cpus).length
  const timestamps = getSampleTimestamps(data, countSamples(cpus))

  return timestamps.map((timestamp, index) => ({
    timestamp,
    value: Math.round(sumAtIndex(cpus, index) / cpuCount),
  }))
}

export function buildRamUsageSeries(data: MemoryStats | null): ChartPoint[] {
  if (!data?.stats.memory || !data.stats.memoryFree) {
    return []
  }

  const timestamps = getSampleTimestamps(data, data.stats.memory.length)

  return timestamps.map((timestamp, index) => ({
    timestamp,
    value: getUsedMemoryAtIndex(data.stats, index),
  }))
}

export function buildPairedUsageSeries(
  stats: SamplesWindow | null,
  firstRecords: StatValuesRecord | undefined,
  secondRecords: StatValuesRecord | undefined
): PairedUsageSeries {
  if (stats === null) {
    return [[], []]
  }

  const sampleCount = Math.max(countSamples(firstRecords), countSamples(secondRecords))
  const timestamps = getSampleTimestamps(stats, sampleCount)

  return [
    timestamps.map((timestamp, index) => ({ timestamp, value: sumAtIndex(firstRecords, index) })),
    timestamps.map((timestamp, index) => ({ timestamp, value: sumAtIndex(secondRecords, index) })),
  ]
}

export function roundUpChartMax(values: number[], { step, fallback, headroom = 1 }: ChartMaxOptions): number {
  if (values.length === 0) {
    return fallback
  }

  return Math.ceil((Math.max(...values) * headroom) / step) * step || fallback
}

export function getChartMaxValue(series: ChartPoint[], options: ChartMaxOptions): number {
  return roundUpChartMax(
    series.map(point => point.value || 0),
    options
  )
}

export function getCpuUsageMaxValue(series: ChartPoint[]): number {
  return getChartMaxValue(series, { step: 100, fallback: 100 })
}

export function getRamUsageMaxValue(data: MemoryStats | null): number {
  return getMaxSample(data?.stats.memory) || RAM_CHART_MAX_FALLBACK
}

export function getPairedUsageMaxValue(
  [firstSeries, secondSeries]: PairedUsageSeries,
  { step }: { step: number }
): number {
  return getChartMaxValue([...firstSeries, ...secondSeries], { step, fallback: 100, headroom: 1.2 })
}
