import type { LinearChartData, LinearChartLineType, SampleValues, ValueFormatter } from '@core/types/chart.ts'
import type { XapiHostStats } from '@vates/types/common'

export type StatsChartId = 'cpu' | 'ram' | 'network' | 'disk' | 'load'

export const STATS_CHART_VIEWS = ['aggregated', 'detailed'] as const

export type StatsChartView = (typeof STATS_CHART_VIEWS)[number]

export type StatsChartViews = Partial<Record<StatsChartId, StatsChartView>>

export type StatsChart = {
  id: StatsChartId
  title: string
  data: LinearChartData
  maxValue: number
  valueFormatter: ValueFormatter
  noDataMessage?: string
  viewLabels?: Record<StatsChartView, string>
}

export type NamedSamples = {
  name: string
  key?: string
  values: SampleValues
  colorIndex?: number
  lineType?: LinearChartLineType
}

export type PoolHostStats<TId extends string = string> = { id: TId; stats: XapiHostStats }

export type ThroughputDirection = { label: string; samples: NamedSamples[] }
