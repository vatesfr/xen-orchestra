import type { NamedSamples, StatsChartId, StatsChartView, StatsChartViews } from '@core/types/stats-chart.ts'
import { averageSamples, type SampleValues, sumSamples } from '@core/utils/linear-chart-series.util.ts'

export function toNamedSamples(
  records: Record<string, SampleValues> | undefined,
  getName: (key: string) => string
): NamedSamples[] {
  return Object.entries(records ?? {}).map(([key, values]) => ({ name: getName(key), values }))
}

export function getStatsChartView(views: StatsChartViews, id: StatsChartId): StatsChartView {
  return views[id] ?? 'aggregated'
}

export function averageLine(name: string, samples: NamedSamples[]): NamedSamples[] {
  return samples.length === 0 ? [] : [{ name, values: averageSamples(samples.map(({ values }) => values)) }]
}

export function sumLine(name: string, samples: NamedSamples[]): NamedSamples[] {
  return samples.length === 0 ? [] : [{ name, values: sumSamples(samples.map(({ values }) => values)) }]
}
