<template>
  <VtsStatsCharts
    v-model:views="views"
    :charts
    :granularity
    :loading="hostStats === undefined"
    :error="hasError || !!lastError"
  />
</template>

<script lang="ts" setup>
import { useObjectStats } from '@/composables/object-stats.composable.ts'
import type { XenApiHost } from '@/libs/xen-api/xen-api.types.ts'
import { useHostStore } from '@/stores/xen-api/host.store.ts'
import type { StatsChartViews } from '@core/composables/stats-charts/stats-chart-builders.composable.ts'
import VtsStatsCharts from '@core/components/stats-charts/VtsStatsCharts.vue'
import { useHostStatsCharts } from '@core/composables/stats-charts/host-stats-charts.composable.ts'
import type { XapiStatsGranularity } from '@vates/types/common'

// The parent re-mounts this component (`key`) when the host or the granularity changes
const { host, granularity } = defineProps<{
  host: XenApiHost
  granularity: XapiStatsGranularity
}>()

const views = defineModel<StatsChartViews>('views', { required: true })

const { getStats, lastError } = useHostStore().subscribe()

const { stats: hostStats, hasError } = useObjectStats<XenApiHost>(getStats, host, granularity)

const charts = useHostStatsCharts(hostStats, views)
</script>
