import type { LinearChartData, LinearChartLineType, ValueFormatter } from '@core/types/chart.ts'
import type { SampleValues } from '@core/utils/linear-chart-series.util.ts'

export type StatsChartId = 'cpu' | 'ram' | 'network' | 'disk' | 'load'

export type StatsChartView = 'aggregated' | 'detailed'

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

export type ThroughputDirection = { label: string; samples: NamedSamples[] }
