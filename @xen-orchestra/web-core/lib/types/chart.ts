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

/** DS color tokens resolved for the canvas of the charts, see `useChartTheme` */
export type ChartColors = {
  background: string
  text: string
  textPrimary: string
  splitLine: string
  primary: string
  secondary: string
  info: string
  success: string
}
