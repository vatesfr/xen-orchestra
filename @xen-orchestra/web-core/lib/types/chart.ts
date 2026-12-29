export type SampleValues = (number | null)[]

export type SamplesWindow = { endTimestamp: number; interval: number }

export type LinearChartLineType = 'solid' | 'dashed' | 'dotted'

export type LinearChartData = {
  label: string
  colorIndex?: number
  lineType?: LinearChartLineType
  data: {
    timestamp: number
    value: number | null
  }[]
}[]

export type ValueFormatter = (value: number | null) => string
