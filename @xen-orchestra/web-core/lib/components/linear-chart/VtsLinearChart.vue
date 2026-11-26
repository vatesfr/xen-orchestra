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
  // d3-time-format specifier for the X axis labels
  timeFormat?: string
  // Gives each series its own colour and line type (12 combinations, cycled), instead of the theme colours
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

// vue-echarts replaces the whole chart on each new option (`notMerge`), which recreates the legend: it would lose the
// series hidden from it and scroll from its first page back to the current one on every refresh. Merged, ECharts keeps
// the legend state, and only the series are replaced, matched by their `id`: their index, as labels can be the same
// (e.g. hosts with the same name) and a new set of labels gets a new chart anyway
const updateOptions: SetOptionOpts = { notMerge: false, replaceMerge: ['series'] }

// Other series (e.g. another view of the stats) get a new chart, so that they start with all their lines shown
const seriesKey = computed(() => data.map(series => series.label).join('\n'))

use([CanvasRenderer, LineChart, GridComponent, TooltipComponent, LegendComponent])

const option = computed<EChartsOption>(() => ({
  // Rotated along with the line types, these colours also apply to the legend icons and the tooltip markers. Keys are
  // only set when used: an `undefined` one would hide the theme defaults
  ...(distinctSeries && seriesColors !== undefined ? { color: seriesColors.value } : {}),
  legend: {
    // A single scrollable row, so that many series (e.g. one per CPU) don't overflow onto the chart
    type: 'scroll',
    data: data.map(series => series.label),
  },
  tooltip: {
    valueFormatter: value => valueFormatter.value(value as number),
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
      hideOverlap: true,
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
    ...(distinctSeries ? { lineStyle: { type: getLinearChartLineType(index) } } : {}),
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
