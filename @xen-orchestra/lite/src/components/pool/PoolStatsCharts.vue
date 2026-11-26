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
import type { XapiStatsGranularity } from '@vates/types/common'
import { differenceBy, isEqual } from 'lodash-es'
import { computed, watch } from 'vue'

// The parent re-mounts this component (`key`) when the granularity changes
const { granularity } = defineProps<{
  granularity: XapiStatsGranularity
}>()

const views = defineModel<StatsChartViews>('views', { required: true })

const { getStats, getByUuid, runningHosts, lastError } = useHostStore().subscribe()

// The running hosts are only known once their metrics are loaded
const { isReady: areHostMetricsReady } = useHostMetricsStore().subscribe()

const { stats, register, unregister } = useFetchStats<XenApiHost>(getStats, granularity)

watch(
  runningHosts,
  (hosts, previousHosts = []) => {
    differenceBy(hosts, previousHosts, 'uuid').forEach(host => register(host))
    differenceBy(previousHosts, hosts, 'uuid').forEach(host => unregister(host))
  },
  { immediate: true }
)

// A host whose stats can't be fetched doesn't hold the others back
const loading = computed(
  () => !areHostMetricsReady.value || stats.value.some(stat => stat.stats === undefined && !stat.hasError)
)

const hasError = computed(() => stats.value.length > 0 && stats.value.every(stat => stat.hasError))

// Read from the store, so that a renamed host gets its new name. The host records change with any of their fields: the
// previous names are kept when they are the same, so that the charts are only rebuilt with new stats
const hostNames = computed<Record<string, string>>(previousNames => {
  const names = Object.fromEntries(
    stats.value.map(({ id, name }) => [id, getByUuid(id as XenApiHost['uuid'])?.name_label ?? name])
  )

  return previousNames !== undefined && isEqual(names, previousNames) ? previousNames : names
})

const hostsStats = computed<PoolHostStats[]>(() =>
  stats.value.flatMap(({ id, response }) =>
    response === undefined ? [] : [{ id, name: hostNames.value[id], stats: response }]
  )
)

const charts = usePoolStatsCharts(hostsStats, views)
</script>
