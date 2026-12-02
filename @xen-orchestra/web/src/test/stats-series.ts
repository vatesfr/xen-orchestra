import type { ChartPoint } from '@/shared/utils/chart-stats.util.ts'

// The window the stats factories (`createHostStats`, `createVmStats`, `createPoolStats`) sample over, in seconds
export const STATS_WINDOW = { endTimestamp: 1000, interval: 10 }

// The timestamps, in milliseconds, of the last two samples of `STATS_WINDOW`
const LAST_SAMPLE_TIMESTAMPS = [STATS_WINDOW.endTimestamp - STATS_WINDOW.interval, STATS_WINDOW.endTimestamp].map(
  timestamp => timestamp * 1000
)

// The series a chart builds from the last samples of `STATS_WINDOW`: one point per sample, the last one at its end
export function toStatsSeries(values: [number] | [number, number]): ChartPoint[] {
  const timestamps = LAST_SAMPLE_TIMESTAMPS.slice(-values.length)

  return values.map((value, index) => ({ timestamp: timestamps[index], value }))
}
