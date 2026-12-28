<template>
  <VueCharts :option autoresize class="vts-linear-chart" />
</template>

<script lang="ts" setup>
import type { LinearChartData, ValueFormatter } from '@core/types/chart.ts'
import { IK_CHART_SERIES_COLORS } from '@core/utils/injection-keys.util.ts'
import { getLinearChartLineType } from '@core/utils/linear-chart-series.util.ts'
import { timeFormat as createTimeFormatter } from 'd3-time-format'
import type { EChartsOption } from 'echarts'
import { LineChart } from 'echarts/charts'
import { GridComponent, LegendComponent, TooltipComponent } from 'echarts/components'
import { use } from 'echarts/core'
import { CanvasRenderer } from 'echarts/renderers'
import { computed, inject } from 'vue'
import VueCharts from 'vue-echarts'

const {
  data,
  valueFormatter: rawValueFormatter,
  maxValue,
  timeFormatter,
  timeMinInterval,
  timeFormat = '%a\n%H:%M',
  distinctSeries,
} = defineProps<{
  data: LinearChartData
  valueFormatter?: ValueFormatter
  maxValue?: number
  // the x-axis labels, for windows of minutes rather than days
  timeFormatter?: (timestamp: number) => string
  // the smallest step between x-axis ticks, in ms (labels without seconds)
  timeMinInterval?: number
  timeFormat?: string
  distinctSeries?: boolean
}>()

const Y_AXIS_MAX_VALUE = 200

const xAxisLabelFormatter = computed(() => createTimeFormatter(timeFormat))

const valueFormatter = computed<ValueFormatter>(() => {
  const formatter = rawValueFormatter

  return value => {
    if (value === null) {
      return ''
    }

    if (formatter === undefined) {
      return value.toString()
    }

    return formatter(value)
  }
})

const seriesColors = inject(IK_CHART_SERIES_COLORS, undefined)

use([CanvasRenderer, LineChart, GridComponent, TooltipComponent, LegendComponent])

function getDistinctSeriesStyle(series: LinearChartData[number], index: number) {
  const lineType = series.lineType ?? getLinearChartLineType(index)

  const color =
    series.colorIndex === undefined || seriesColors === undefined
      ? undefined
      : seriesColors.value[series.colorIndex % seriesColors.value.length]

  if (color === undefined) {
    return { lineStyle: { type: lineType } }
  }

  return { itemStyle: { color }, lineStyle: { type: lineType, color } }
}

const option = computed<EChartsOption>(() => ({
  ...(distinctSeries && seriesColors !== undefined ? { color: seriesColors.value } : {}),
  legend: {
    ...(distinctSeries ? { type: 'scroll' } : {}),
    data: data.map(series => series.label),
  },
  tooltip: {
    valueFormatter: value => valueFormatter.value(value as number),
    ...(distinctSeries ? { order: 'valueDesc' } : {}),
    // This is to calculate the position so that the tooltip is always inside the container.
    // see : https://echarts.apache.org/en/option.html#tooltip.confine
    confine: true,
  },
  xAxis: {
    type: 'time',
    minInterval: timeMinInterval,
    axisLabel: {
      formatter: (timestamp: number) => timeFormatter?.(timestamp) ?? xAxisLabelFormatter.value(new Date(timestamp)),
      showMaxLabel: false,
      showMinLabel: false,
      ...(distinctSeries ? { hideOverlap: true } : {}),
    },
  },
  yAxis: {
    type: 'value',
    axisLabel: {
      formatter: valueFormatter.value,
    },
    max: maxValue ?? Y_AXIS_MAX_VALUE,
  },
  series: data.map((series, index) => ({
    type: 'line',
    id: String(index),
    name: series.label,
    z: index + 1,
    encode: { x: 0, y: 1, itemId: 0 },
    ...(distinctSeries ? getDistinctSeriesStyle(series, index) : {}),
    data: series.data.map(item => [item.timestamp, isNaN(item.value ?? NaN) ? null : item.value]),
  })),
}))
</script>

<style lang="postcss" scoped>
.vts-linear-chart {
  width: 100%;
  height: 30rem;
}
</style>
