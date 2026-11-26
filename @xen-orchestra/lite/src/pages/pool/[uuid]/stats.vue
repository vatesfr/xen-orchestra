<template>
  <div class="stats">
    <VtsStatsPeriodDropdown v-model:granularity="granularity" />
    <PoolStatsCharts :key="granularity" v-model:views="views" :granularity />
  </div>
</template>

<script lang="ts" setup>
import PoolStatsCharts from '@/components/pool/PoolStatsCharts.vue'
import { usePageTitleStore } from '@/stores/page-title.store.ts'
import type { StatsChartViews } from '@core/composables/stats-charts/stats-chart-builders.composable.ts'
import VtsStatsPeriodDropdown from '@core/components/stats-period-dropdown/VtsStatsPeriodDropdown.vue'
import type { XapiStatsGranularity } from '@vates/types/common'
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'

usePageTitleStore().setTitle(useI18n().t('stats'))

const granularity = ref<XapiStatsGranularity>('seconds')

const views = ref<StatsChartViews>({})
</script>

<style lang="postcss" scoped>
.stats {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 0.8rem;
  min-height: 0;
  padding: 0.8rem;
  overflow-y: auto;
}
</style>
