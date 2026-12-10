<template>
  <VtsStatsCharts v-model:views="views" :charts :granularity :loading :error="hasError || !!lastError" />
</template>

<script lang="ts" setup>
import useFetchStats from '@/composables/fetch-stats.composable.ts'
import type { XenApiHost } from '@/libs/xen-api/xen-api.types.ts'
import { useHostMetricsStore } from '@/stores/xen-api/host-metrics.store.ts'
import { useHostStore } from '@/stores/xen-api/host.store.ts'
import type { StatsChartViews } from '@core/composables/stats-charts/stats-chart-builders.composable.ts'
import VtsStatsCharts from '@core/components/stats-charts/VtsStatsCharts.vue'
import { type PoolHostStats, usePoolStatsCharts } from '@core/composables/stats-charts/pool-stats-charts.composable.ts'
import { keepIfEqual } from '@core/utils/keep-if-equal.util.ts'
import type { XapiStatsGranularity } from '@vates/types/common'
import { differenceBy } from 'lodash-es'
import { computed, watch } from 'vue'

const { granularity } = defineProps<{
  granularity: XapiStatsGranularity
}>()

const views = defineModel<StatsChartViews>('views', { required: true })

const { getStats, getByUuid, runningHosts, lastError } = useHostStore().subscribe()

const { isReady: areHostMetricsReady } = useHostMetricsStore().subscribe()

const { stats, register, unregister } = useFetchStats<XenApiHost>(getStats, () => granularity)

watch(
  runningHosts,
  (hosts, previousHosts = []) => {
    differenceBy(hosts, previousHosts, 'uuid').forEach(host => register(host))
    differenceBy(previousHosts, hosts, 'uuid').forEach(host => unregister(host))
  },
  { immediate: true }
)

const loading = computed(
  () => !areHostMetricsReady.value || stats.value.some(stat => stat.stats === undefined && !stat.hasError)
)

const hasError = computed(() => stats.value.length > 0 && stats.value.every(stat => stat.hasError))

const hostNames = computed<Record<string, string>>(previousNames =>
  keepIfEqual(
    previousNames,
    Object.fromEntries(stats.value.map(({ id, name }) => [id, getByUuid(id as XenApiHost['uuid'])?.name_label ?? name]))
  )
)

const hostsStats = computed<PoolHostStats[]>(() =>
  stats.value.flatMap(({ id, response }) =>
    response === undefined ? [] : [{ id, name: hostNames.value[id], stats: response }]
  )
)

const charts = usePoolStatsCharts(hostsStats, views)
</script>
