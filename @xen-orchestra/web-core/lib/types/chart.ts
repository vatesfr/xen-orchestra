export type LinearChartData = {
  label: string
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
}
