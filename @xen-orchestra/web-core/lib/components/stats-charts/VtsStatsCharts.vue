<template>
  <!-- After a failed refresh, the charts of the previous stats are kept rather than replaced by the error -->
  <VtsStateHero v-if="error && charts.length === 0" format="page" type="error" size="large">
    {{ t('error-no-data') }}
  </VtsStateHero>
  <VtsStateHero v-else-if="loading" format="page" type="busy" size="large" />
  <VtsStateHero v-else-if="charts.length === 0" format="page" type="no-data" size="large">
    {{ t('no-data-to-calculate') }}
  </VtsStateHero>
  <div v-else :class="className" class="vts-stats-charts">
    <UiCard v-for="chart in charts" :key="chart.id" :has-error="error">
      <div class="card-header">
        <UiCardTitle>
          {{ chart.title }}
          <template #description>{{ periodLabel }}</template>
        </UiCardTitle>
        <VtsDropdownSelect
          v-if="chart.viewLabels"
          :model-value="getStatsChartView(views, chart.id)"
          :options="getViewOptions(chart.viewLabels)"
          variant="secondary"
          size="small"
          @update:model-value="view => setView(chart.id, view)"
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
  </div>
</template>

<script lang="ts" setup>
import VtsDropdownSelect from '@core/components/dropdown-select/VtsDropdownSelect.vue'
import VtsStateHero from '@core/components/state-hero/VtsStateHero.vue'
import UiCard from '@core/components/ui/card/UiCard.vue'
import UiCardTitle from '@core/components/ui/card-title/UiCardTitle.vue'
import {
  getStatsChartView,
  type StatsChart,
  type StatsChartId,
  type StatsChartView,
  type StatsChartViews,
} from '@core/composables/stats-charts/stats-chart-builders.composable.ts'
import { useStatsGranularityLabel } from '@core/composables/stats-charts/stats-granularity.composable.ts'
import { useUiStore } from '@core/stores/ui.store.ts'
import type { XapiStatsGranularity } from '@vates/types/common'
import { computed, defineAsyncComponent } from 'vue'
import { useI18n } from 'vue-i18n'

const { granularity } = defineProps<{
  charts: StatsChart[]
  granularity: XapiStatsGranularity
  loading: boolean
  error?: boolean
}>()

const views = defineModel<StatsChartViews>('views', { required: true })

// d3-time-format specifiers suited to the time span covered by each granularity
const STATS_TIME_FORMATS: Record<XapiStatsGranularity, string> = {
  seconds: '%H:%M',
  minutes: '%H:%M',
  hours: '%a\n%H:%M',
  days: '%d %b',
}

const VtsLinearChart = defineAsyncComponent(() => import('@core/components/linear-chart/VtsLinearChart.vue'))

const { t } = useI18n()

const uiStore = useUiStore()

const getGranularityLabel = useStatsGranularityLabel()

const periodLabel = computed(() => getGranularityLabel(granularity))

const timeFormat = computed(() => STATS_TIME_FORMATS[granularity])

function getViewOptions(viewLabels: Record<StatsChartView, string>) {
  return (['aggregated', 'detailed'] as const).map(view => ({ value: view, label: viewLabels[view] }))
}

function setView(id: StatsChartId, view: StatsChartView) {
  views.value = { ...views.value, [id]: view }
}

const className = computed(() => ({ mobile: uiStore.isSmall }))
</script>

<style lang="postcss" scoped>
.vts-stats-charts {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.8rem;

  .card-header {
    display: flex;
    gap: 1.6rem;
    align-items: flex-start;
    justify-content: space-between;
  }

  &.mobile {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
