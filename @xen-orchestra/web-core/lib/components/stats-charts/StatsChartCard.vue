<template>
  <UiCard :has-error>
    <div class="card-header">
      <UiCardTitle>
        {{ chart.title }}
        <template #description>{{ periodLabel }}</template>
      </UiCardTitle>
      <VtsDropdownSelect
        v-if="viewOptions.length > 0"
        v-model="view"
        :options="viewOptions"
        variant="secondary"
        size="small"
      />
    </div>
    <VtsStateHero v-if="chart.data.length === 0" format="card" type="no-data" size="medium">
      {{ chart.noDataMessage ?? t('no-data-to-calculate') }}
    </VtsStateHero>
    <VtsLinearChart
      v-else
      :data="chart.data"
      :max-value="chart.maxValue"
      :value-formatter="chart.valueFormatter"
      :time-format
      :distinct-series="chart.data.length > 1"
    />
  </UiCard>
</template>

<script lang="ts" setup>
import VtsDropdownSelect, { type DropdownSelectOption } from '@core/components/dropdown-select/VtsDropdownSelect.vue'
import VtsStateHero from '@core/components/state-hero/VtsStateHero.vue'
import UiCard from '@core/components/ui/card/UiCard.vue'
import UiCardTitle from '@core/components/ui/card-title/UiCardTitle.vue'
import {
  getStatsChartView,
  type StatsChart,
  type StatsChartView,
  type StatsChartViews,
} from '@core/composables/stats-charts/stats-chart-builders.composable.ts'
import { computed, defineAsyncComponent } from 'vue'
import { useI18n } from 'vue-i18n'

const { chart } = defineProps<{
  chart: StatsChart
  periodLabel: string
  timeFormat: string
  hasError?: boolean
}>()

const views = defineModel<StatsChartViews>('views', { required: true })

const STATS_CHART_VIEWS: StatsChartView[] = ['aggregated', 'detailed']

const VtsLinearChart = defineAsyncComponent(() => import('@core/components/linear-chart/VtsLinearChart.vue'))

const { t } = useI18n()

const view = computed({
  get: () => getStatsChartView(views.value, chart.id),
  set: newView => {
    views.value = { ...views.value, [chart.id]: newView }
  },
})

const viewOptions = computed<DropdownSelectOption<StatsChartView>[]>(() => {
  const viewLabels = chart.viewLabels

  if (viewLabels === undefined) {
    return []
  }

  return STATS_CHART_VIEWS.map(chartView => ({ value: chartView, label: viewLabels[chartView] }))
})
</script>

<style lang="postcss" scoped>
.card-header {
  display: flex;
  gap: 1.6rem;
  align-items: flex-start;
  justify-content: space-between;
}
</style>
