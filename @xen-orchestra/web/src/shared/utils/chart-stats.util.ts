import { ONE_GB } from '@/shared/constants.ts'
import { formatSizeRaw } from '@core/utils/size.util.ts'
import { formatSpeedRaw } from '@core/utils/speed.util.ts'

export type ChartPoint = { timestamp: number; value: number }

export type PairedUsageSeries = [ChartPoint[], ChartPoint[]]

type StatValues = (number | null)[]

type StatValuesRecord = Record<string, StatValues>

type StatsWindow = { endTimestamp: number; interval: number }

type CpuStats = StatsWindow & { stats: { cpus?: StatValuesRecord } }

type MemorySamples = { memory?: StatValues; memoryFree?: StatValues }

type MemoryStats = StatsWindow & { stats: MemorySamples }

type ChartMaxOptions = { step: number; fallback: number; headroom?: number }

export const RAM_CHART_MAX_FALLBACK = ONE_GB

export function sumAtIndex(records: StatValuesRecord | undefined, index: number): number {
  return Object.values(records ?? {}).reduce((sum, values) => sum + (values[index] ?? NaN), 0)
}

export function countSamples(records: StatValuesRecord | undefined): number {
  return Object.values(records ?? {})[0]?.length ?? 0
}

export function getMaxSample(values: StatValues | undefined): number {
  return Math.max(...(values ?? []).map(value => value || 0), 0)
}

export function getUsedMemoryAtIndex(stats: MemorySamples, index: number): number {
  return (stats.memory?.[index] ?? NaN) - (stats.memoryFree?.[index] ?? NaN)
}

export function buildTimestamps(stats: StatsWindow, dataLength: number): number[] {
  const timestampStart = stats.endTimestamp - stats.interval * (dataLength - 1)

  return Array.from({ length: dataLength }, (_, index) => (timestampStart + index * stats.interval) * 1000)
}

export function buildCpuUsageSeries(data: CpuStats | null): ChartPoint[] {
  const cpus = data?.stats.cpus

  if (!cpus) {
    return []
  }

  const cpuCount = Object.keys(cpus).length
  const timestamps = buildTimestamps(data, countSamples(cpus))

  return timestamps.map((timestamp, index) => ({
    timestamp,
    value: Math.round(sumAtIndex(cpus, index) / cpuCount),
  }))
}

export function buildRamUsageSeries(data: MemoryStats | null): ChartPoint[] {
  if (!data?.stats.memory || !data.stats.memoryFree) {
    return []
  }

  const timestamps = buildTimestamps(data, data.stats.memory.length)

  return timestamps.map((timestamp, index) => ({
    timestamp,
    value: getUsedMemoryAtIndex(data.stats, index),
  }))
}

export function buildPairedUsageSeries(
  stats: StatsWindow | null,
  firstRecords: StatValuesRecord | undefined,
  secondRecords: StatValuesRecord | undefined
): PairedUsageSeries {
  if (stats === null) {
    return [[], []]
  }

  const sampleCount = Math.max(countSamples(firstRecords), countSamples(secondRecords))
  const timestamps = buildTimestamps(stats, sampleCount)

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

export function formatChartBytes(value: number | null): string {
  if (value === null) {
    return ''
  }

  const size = formatSizeRaw(value, 1)

  return `${size.value} ${size.prefix}`
}

export function formatChartSpeed(value: number | null): string {
  if (value === null) {
    return ''
  }

  const speed = formatSpeedRaw(value, { maxDecimals: 1 })

  return `${speed.value} ${speed.prefix}`
}

const SPEED_CHART_MAX_FALLBACK = 1024 ** 2 // 1 MiB/s

/**
 * Top of a speed chart: the peak rounded up to a round value in its unit, so its label reads well,
 * e.g. 182.4 MiB/s → 200 MiB/s, 1.5 GiB/s → 2 GiB/s
 */
export function getSpeedMaxValue(series: ChartPoint[]): number {
  const values = series.map(point => point.value || 0)
  const peak = Math.max(0, ...values)

  if (peak === 0) {
    return SPEED_CHART_MAX_FALLBACK
  }

  const unit = 1024 ** Math.min(4, Math.floor(Math.log2(peak) / 10))
  const step = unit * 10 ** Math.floor(Math.log10(peak / unit))

  return roundUpChartMax(values, { step, fallback: SPEED_CHART_MAX_FALLBACK })
}
