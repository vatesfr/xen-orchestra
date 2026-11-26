<template>
  <VtsStatsCharts :charts :granularity :loading :error="hasError || !!lastError" />
</template>

<script lang="ts" setup>
import useFetchStats from '@/composables/fetch-stats.composable.ts'
import type { XenApiHost } from '@/libs/xen-api/xen-api.types.ts'
import { useHostMetricsStore } from '@/stores/xen-api/host-metrics.store.ts'
import { useHostStore } from '@/stores/xen-api/host.store.ts'
import VtsStatsCharts from '@core/components/stats-charts/VtsStatsCharts.vue'
import { type PoolHostStats, usePoolStatsCharts } from '@core/composables/stats-charts/pool-stats-charts.composable.ts'
import type { XapiStatsGranularity } from '@vates/types/common'
import { differenceBy } from 'lodash-es'
import { computed, watch } from 'vue'

// The parent re-mounts this component (`key`) when the granularity changes
const { granularity, showTotals } = defineProps<{
  granularity: XapiStatsGranularity
  showTotals: boolean
}>()

const { getStats, runningHosts, lastError } = useHostStore().subscribe()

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

const hostsStats = computed<PoolHostStats[]>(() =>
  stats.value.flatMap(({ name, response }) => (response === undefined ? [] : [{ name, stats: response }]))
)

const charts = usePoolStatsCharts(hostsStats, () => showTotals)
</script>
