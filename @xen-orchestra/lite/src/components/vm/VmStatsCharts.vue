<template>
  <VtsStatsCharts
    v-model:views="views"
    :charts
    :granularity
    :loading="vmStats === undefined"
    :error="hasError || !!lastError"
  />
</template>

<script lang="ts" setup>
import { useObjectStats } from '@/composables/object-stats.composable.ts'
import type { XenApiVm } from '@/libs/xen-api/xen-api.types.ts'
import { useVmStore } from '@/stores/xen-api/vm.store.ts'
import type { StatsChartViews } from '@core/composables/stats-charts/stats-chart-builders.composable.ts'
import VtsStatsCharts from '@core/components/stats-charts/VtsStatsCharts.vue'
import { useVmStatsCharts } from '@core/composables/stats-charts/vm-stats-charts.composable.ts'
import type { XapiStatsGranularity } from '@vates/types/common'

// The parent re-mounts this component (`key`) when the VM or the granularity changes
const { vm, granularity } = defineProps<{
  vm: XenApiVm
  granularity: XapiStatsGranularity
}>()

const views = defineModel<StatsChartViews>('views', { required: true })

const { getStats, lastError } = useVmStore().subscribe()

const { stats: vmStats, hasError } = useObjectStats<XenApiVm>(getStats, vm, granularity)

const charts = useVmStatsCharts(vmStats, views)
</script>
