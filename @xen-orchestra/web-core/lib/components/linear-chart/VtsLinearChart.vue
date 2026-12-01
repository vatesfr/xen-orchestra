<template>
  <VueCharts :option autoresize class="vts-linear-chart" />
</template>

<script lang="ts" setup>
import type { LinearChartData, ValueFormatter } from '@core/types/chart.ts'
import { timeFormat as createTimeFormatter } from 'd3-time-format'
import type { EChartsOption } from 'echarts'
import { LineChart } from 'echarts/charts'
import { GridComponent, LegendComponent, TooltipComponent } from 'echarts/components'
import { use } from 'echarts/core'
import { CanvasRenderer } from 'echarts/renderers'
import { computed } from 'vue'
import VueCharts from 'vue-echarts'

const {
  data,
  valueFormatter: rawValueFormatter,
  maxValue,
  timeFormat = '%a\n%H:%M',
} = defineProps<{
  data: LinearChartData
  valueFormatter?: ValueFormatter
  maxValue?: number
  // d3-time-format specifier for the X axis labels
  timeFormat?: string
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

use([CanvasRenderer, LineChart, GridComponent, TooltipComponent, LegendComponent])

const option = computed<EChartsOption>(() => ({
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
    name: series.label,
    zlevel: index + 1,
    lineStyle: series.dashed ? { type: 'dashed' } : undefined,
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
