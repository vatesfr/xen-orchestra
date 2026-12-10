<template>
  <VtsStatsLayout v-model:granularity="granularity">
    <PoolStatsCharts v-model:views="views" :granularity />
  </VtsStatsLayout>
</template>

<script lang="ts" setup>
import PoolStatsCharts from '@/components/pool/PoolStatsCharts.vue'
import { usePageTitleStore } from '@/stores/page-title.store.ts'
import type { StatsChartViews } from '@core/composables/stats-charts/stats-chart-builders.composable.ts'
import VtsStatsLayout from '@core/components/stats-layout/VtsStatsLayout.vue'
import type { XapiStatsGranularity } from '@vates/types/common'
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'

usePageTitleStore().setTitle(useI18n().t('stats'))

const granularity = ref<XapiStatsGranularity>('seconds')

const views = ref<StatsChartViews>({})
</script>
