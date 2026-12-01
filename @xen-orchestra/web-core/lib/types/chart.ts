export type LinearChartData = {
  label: string
  // e.g. to set a total apart from the series it sums
  dashed?: boolean
  data: {
    timestamp: number
    value: number | null
  }[]
}[]

export type ValueFormatter = (value: number | null) => string
