<template>
  <VueCharts :key="seriesKey" :option :update-options autoresize class="vts-linear-chart" />
</template>

<script lang="ts" setup>
import { CHART_SERIES_COLORS_KEY } from '@core/composables/chart-theme.composable.ts'
import type { LinearChartData, ValueFormatter } from '@core/types/chart.ts'
import { getLinearChartLineType } from '@core/utils/linear-chart-series.util.ts'
import { timeFormat as createTimeFormatter } from 'd3-time-format'
import type { EChartsOption, SetOptionOpts } from 'echarts'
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
  timeFormat = '%a\n%H:%M',
  distinctSeries,
} = defineProps<{
  data: LinearChartData
  valueFormatter?: ValueFormatter
  maxValue?: number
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

const seriesColors = inject(CHART_SERIES_COLORS_KEY, undefined)

const updateOptions: SetOptionOpts = { notMerge: false, replaceMerge: ['series'] }

const seriesKey = computed(() => data.map(series => series.label).join('\n'))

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
    axisLabel: {
      formatter: (timestamp: number) => xAxisLabelFormatter.value(new Date(timestamp)),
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
    zlevel: index + 1,
    // Identifies each point by its timestamp, so that on update the kept points slide horizontally
    // instead of each point morphing vertically into the value of its new position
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
