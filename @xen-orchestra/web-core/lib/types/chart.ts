export type LinearChartLineType = 'solid' | 'dashed' | 'dotted'

export type LinearChartData = {
  label: string
  // Used with `distinctSeries`: series sharing a `colorIndex` are drawn in the same color
  colorIndex?: number
  lineType?: LinearChartLineType
  data: {
    timestamp: number
    value: number | null
  }[]
}[]

export type ValueFormatter = (value: number | null) => string
