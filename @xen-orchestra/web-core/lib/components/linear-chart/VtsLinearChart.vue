<template>
  <div class="vts-linear-chart" :class="{ compact }">
    <div class="plot">
      <template v-if="compact">
        <span class="axis-label max typo-body-regular-small">{{ valueFormatter(yAxisMax) }}</span>
        <span class="axis-label min typo-body-regular-small">{{ MIN_AXIS_LABEL }}</span>
      </template>
      <VueCharts :option autoresize class="chart" />
    </div>
    <VtsLegendList v-if="compact" horizontal class="legend">
      <UiLegend
        v-for="(series, index) in data"
        :key="series.label"
        :accent="index === 0 ? 'info' : 'warning'"
        :value="valueFormatter(getLastValue(series))"
      >
        {{ series.label }}
      </UiLegend>
    </VtsLegendList>
  </div>
</template>

<script lang="ts" setup>
import VtsLegendList from '@core/components/legend-list/VtsLegendList.vue'
import UiLegend from '@core/components/ui/legend/UiLegend.vue'
import type { LinearChartData, ValueFormatter } from '@core/types/chart.ts'
import { injectStrict } from '@core/utils/inject-strict.util.ts'
import { IK_CHART_COLORS, IK_CHART_SERIES_COLORS } from '@core/utils/injection-keys.util.ts'
import { getLinearChartLineType } from '@core/utils/linear-chart-series.util.ts'
import { formatDateTime } from '@core/utils/time.util.ts'
import { timeFormat as createTimeFormatter } from 'd3-time-format'
import type { EChartsOption, LineSeriesOption, TooltipComponentFormatterCallbackParams } from 'echarts'
import { LineChart } from 'echarts/charts'
import { GridComponent, LegendComponent, TooltipComponent } from 'echarts/components'
import { use } from 'echarts/core'
import { CanvasRenderer } from 'echarts/renderers'
import { escape } from 'lodash-es'
import { computed, inject } from 'vue'
import VueCharts from 'vue-echarts'

const {
  data,
  valueFormatter: rawValueFormatter,
  maxValue,
  timeFormat = '%a\n%H:%M',
  distinctSeries,
  compact,
  live,
} = defineProps<{
  data: LinearChartData
  valueFormatter?: ValueFormatter
  maxValue?: number
  timeFormat?: string
  distinctSeries?: boolean
  /**
   * Small variant for the side panel cards: no time axis, gridlines on quarters of `maxValue`, which is labeled with 0
   * only, legend with the latest value of each series. The first series is solid, the next ones dashed.
   */
  compact?: boolean
  /** Compact only: marks the end of the first series with a dot, as it is still being drawn */
  live?: boolean
}>()

const Y_AXIS_MAX_VALUE = 200

// compact: the minimum is always 0, shown as is whatever the unit
const MIN_AXIS_LABEL = '0'

const xAxisLabelFormatter = computed(() => createTimeFormatter(timeFormat))

const chartColors = injectStrict(IK_CHART_COLORS, 'VtsLinearChart needs useChartTheme() to be called by the app')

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

const yAxisMax = computed(() => maxValue ?? Y_AXIS_MAX_VALUE)

function getLastValue(series: LinearChartData[number]): number | null {
  for (let i = series.data.length - 1; i >= 0; i--) {
    const { value } = series.data[i]
    if (value !== null) {
      return value
    }
  }

  return null
}

function toPoints(series: LinearChartData[number]): [number, number | null][] {
  return series.data.map(item => [item.timestamp, isNaN(item.value ?? NaN) ? null : item.value])
}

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

const defaultOption = computed<EChartsOption>(() => ({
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
    max: yAxisMax.value,
  },
  series: data.map((series, index) => ({
    type: 'line',
    id: String(index),
    name: series.label,
    z: index + 1,
    encode: { x: 0, y: 1, itemId: 0 },
    ...(distinctSeries ? getDistinctSeriesStyle(series, index) : {}),
    data: toPoints(series),
  })),
}))

// the tooltip of the compact variant, laid out like the DS tooltip: full date and time, then each series as a legend
function formatCompactTooltip(rawParams: TooltipComponentFormatterCallbackParams): string {
  const params = Array.isArray(rawParams) ? rawParams : [rawParams]
  const first = params[0]
  if (first === undefined) {
    return ''
  }

  const [timestamp] = first.value as [number, number | null]
  const rows = params.map(({ seriesName, value }) => {
    const [, seriesValue] = value as [number, number | null]

    return `<div class="row"><span class="circle"></span>${escape(seriesName)}<span class="value">${escape(valueFormatter.value(seriesValue))}</span></div>`
  })

  return `<div>${formatDateTime(timestamp)}</div>${rows.join('')}`
}

const compactOption = computed<EChartsOption>(() => {
  const { info, secondary, text, textPrimary, background } = chartColors.value
  const max = yAxisMax.value

  // the symbol only shows on hover, on the pointed sample: a dot with a border of the background color
  const symbolStyle = { symbolSize: 8, itemStyle: { borderColor: background, borderWidth: 2 } } as const

  const series: LineSeriesOption[] = data.map((series, index) => ({
    type: 'line',
    name: series.label,
    color: index === 0 ? info : secondary,
    lineStyle: { width: 2, type: index === 0 ? 'solid' : [5, 4] },
    ...symbolStyle,
    data: toPoints(series),
  }))

  const lastPoint = live ? data[0]?.data.at(-1) : undefined
  if (lastPoint !== undefined) {
    series.push({
      type: 'line',
      color: info,
      showSymbol: true,
      silent: true,
      tooltip: { show: false },
      ...symbolStyle,
      data: [[lastPoint.timestamp, lastPoint.value]],
    })
  }

  return {
    grid: { top: 4, right: 6, bottom: 8, left: 0 },
    tooltip: {
      trigger: 'axis',
      confine: true,
      axisPointer: { type: 'line', lineStyle: { color: text, width: 1, type: 'solid' } },
      className: 'tooltip typo-body-regular-small',
      backgroundColor: textPrimary,
      borderWidth: 0,
      borderRadius: 4,
      padding: [4, 8],
      textStyle: { color: background },
      formatter: formatCompactTooltip,
    },
    xAxis: { type: 'time', show: false },
    yAxis: {
      type: 'value',
      min: 0,
      max,
      interval: max / 4,
      axisLabel: { show: false },
    },
    series,
  }
})

const option = computed<EChartsOption>(() => (compact ? compactOption.value : defaultOption.value))
</script>

<style lang="postcss" scoped>
.vts-linear-chart {
  width: 100%;

  .chart {
    width: 100%;
    height: 30rem;
  }

  &.compact {
    display: flex;
    flex-direction: column;
    gap: 1.2rem;

    .plot {
      position: relative;
      padding-block-start: 2.6rem;
    }

    .chart {
      height: 11.6rem;
    }

    .axis-label {
      position: absolute;
      inset-inline-start: 0;
      /* above the chart container, positioned too */
      z-index: 1;
      color: var(--color-neutral-txt-secondary);

      &.max {
        inset-block-start: 0;
      }

      &.min {
        inset-block-end: 0;
      }
    }

    .legend {
      justify-content: flex-end;
    }

    /* the tooltip is rendered by ECharts, outside of the Vue tree: the rows mimic UiLegend */
    :deep(.tooltip) {
      .row {
        display: flex;
        align-items: center;
        gap: 0.8rem;
      }

      .circle {
        width: 0.8rem;
        height: 0.8rem;
        border-radius: 50%;
        background-color: var(--color-info-data);
      }

      .row:nth-child(n + 3) .circle {
        background-color: var(--color-warning-data);
      }

      .value {
        margin-inline-start: auto;
      }
    }
  }
}
</style>
