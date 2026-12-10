<template>
  <ComponentStory
    v-slot="{ properties }"
    :params="[
      prop('charts').type('StatsChart[]').preset(charts).required().widget(),
      prop('granularity')
        .type('XapiStatsGranularity')
        .enum('seconds', 'minutes', 'hours', 'days')
        .preset('seconds')
        .required()
        .widget(),
      prop('loading').bool().required().widget(),
      prop('error').bool().widget(),
      model('views')
        .preset({})
        .prop(p => p.type('StatsChartViews'))
        .required()
        .help('View of each chart, aggregated when not set'),
    ]"
  >
    <VtsStatsCharts v-bind="properties" />
  </ComponentStory>
</template>

<script lang="ts" setup>
import ComponentStory from '@/components/component-story/ComponentStory.vue'
import { model, prop } from '@/libs/story/story-param.ts'
import type { StatsChart } from '@core/composables/stats-charts/stats-chart-builders.composable.ts'
import VtsStatsCharts from '@core/components/stats-charts/VtsStatsCharts.vue'

const SAMPLE_COUNT = 60

const now = Date.now()

function buildSeries(label: string, getValue: (index: number) => number) {
  return {
    label,
    data: Array.from({ length: SAMPLE_COUNT }, (_, index) => ({
      timestamp: now - (SAMPLE_COUNT - index) * 5000,
      value: getValue(index),
    })),
  }
}

const charts: StatsChart[] = [
  {
    id: 'cpu',
    title: 'CPU usage',
    data: [
      buildSeries('CPU 0', index => 20 + 10 * Math.sin(index / 5)),
      buildSeries('CPU 1', index => 40 + 15 * Math.cos(index / 7)),
      buildSeries('CPU 2', index => 60 + 10 * Math.sin(index / 3)),
      buildSeries('CPU 3', index => 30 + 20 * Math.cos(index / 4)),
    ],
    maxValue: 100,
    valueFormatter: value => (value === null ? '' : `${value.toFixed(0)}%`),
    viewLabels: { aggregated: 'Average', detailed: 'Per CPU' },
  },
  {
    id: 'ram',
    title: 'RAM usage',
    data: [],
    maxValue: 100,
    valueFormatter: value => String(value ?? ''),
    noDataMessage: 'Guest tools are required to show the RAM usage',
  },
]
</script>
