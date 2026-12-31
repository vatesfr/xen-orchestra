import type { SampleValues } from '@core/types/chart.ts'
import type {
  NamedSamples,
  StatsChart,
  StatsChartId,
  StatsChartView,
  StatsChartViews,
} from '@core/types/stats-chart.ts'
import { averageSamples, sumSamples } from '@core/utils/linear-chart-series.util.ts'
import type { XapiStatsGranularity } from '@vates/types/common'

export const STATS_GRANULARITIES: XapiStatsGranularity[] = ['seconds', 'minutes', 'hours', 'days']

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

export function compactStatsCharts(charts: (StatsChart | undefined)[]): StatsChart[] {
  return charts.filter(chart => chart !== undefined)
}
