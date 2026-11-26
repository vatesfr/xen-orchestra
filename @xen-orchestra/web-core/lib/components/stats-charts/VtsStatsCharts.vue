<template>
  <VtsStateHero v-if="error && charts.length === 0" format="page" type="error" size="large">
    {{ t('error-no-data') }}
  </VtsStateHero>
  <VtsStateHero v-else-if="loading" format="page" type="busy" size="large" />
  <VtsStateHero v-else-if="charts.length === 0" format="page" type="no-data" size="large">
    {{ t('no-data-to-calculate') }}
  </VtsStateHero>
  <div v-else :class="className" class="vts-stats-charts">
    <StatsChartCard
      v-for="chart in charts"
      :key="chart.id"
      v-model:views="views"
      :chart
      :period-label
      :time-format
      :has-error="error"
    />
  </div>
</template>

<script lang="ts" setup>
import VtsStateHero from '@core/components/state-hero/VtsStateHero.vue'
import StatsChartCard from '@core/components/stats-charts/StatsChartCard.vue'
import type { StatsChart, StatsChartViews } from '@core/composables/stats-charts/stats-chart-builders.composable.ts'
import { useStatsGranularityLabel } from '@core/composables/stats-charts/stats-granularity.composable.ts'
import { useUiStore } from '@core/stores/ui.store.ts'
import type { XapiStatsGranularity } from '@vates/types/common'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { granularity } = defineProps<{
  charts: StatsChart[]
  granularity: XapiStatsGranularity
  loading: boolean
  error?: boolean
}>()

const views = defineModel<StatsChartViews>('views', { required: true })

const STATS_TIME_FORMATS: Record<XapiStatsGranularity, string> = {
  seconds: '%H:%M',
  minutes: '%H:%M',
  hours: '%a\n%H:%M',
  days: '%d %b',
}

const { t } = useI18n()

const uiStore = useUiStore()

const getGranularityLabel = useStatsGranularityLabel()

const periodLabel = computed(() => getGranularityLabel(granularity))

const timeFormat = computed(() => STATS_TIME_FORMATS[granularity])

const className = computed(() => ({ mobile: uiStore.isSmall }))
</script>

<style lang="postcss" scoped>
.vts-stats-charts {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.8rem;

  &.mobile {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
