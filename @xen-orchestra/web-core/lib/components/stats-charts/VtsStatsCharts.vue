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
      <UiCardTitle>
        {{ chart.title }}
        <template #description>{{ periodLabel }}</template>
      </UiCardTitle>
      <VtsStateHero v-if="chart.data.length === 0" format="card" type="no-data" size="medium">
        {{ chart.noDataMessage ?? t('no-data-to-calculate') }}
      </VtsStateHero>
      <VtsLinearChart
        v-else
        :data="chart.data"
        :max-value="chart.maxValue"
        :value-formatter="chart.valueFormatter"
        :time-format
      />
    </UiCard>
  </div>
</template>

<script lang="ts" setup>
import VtsStateHero from '@core/components/state-hero/VtsStateHero.vue'
import UiCard from '@core/components/ui/card/UiCard.vue'
import UiCardTitle from '@core/components/ui/card-title/UiCardTitle.vue'
import type { StatsChart } from '@core/composables/stats-charts/stats-chart-builders.composable.ts'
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
