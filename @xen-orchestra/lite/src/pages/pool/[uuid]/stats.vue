<template>
  <VtsStatsLayout v-model:granularity="granularity">
    <VtsStatsCharts v-model:views="views" :charts :granularity :loading :error="hasError || !!lastError" />
  </VtsStatsLayout>
</template>

<script lang="ts" setup>
import useFetchStats from '@/composables/fetch-stats.composable.ts'
import { GRANULARITY } from '@/libs/xapi-stats.ts'
import type { XenApiHost } from '@/libs/xen-api/xen-api.types.ts'
import { usePageTitleStore } from '@/stores/page-title.store.ts'
import { useHostMetricsStore } from '@/stores/xen-api/host-metrics.store.ts'
import { useHostStore } from '@/stores/xen-api/host.store.ts'
import type { StatsChartViews } from '@core/types/stats-chart.ts'
import VtsStatsCharts from '@core/components/stats-charts/VtsStatsCharts.vue'
import VtsStatsLayout from '@core/components/stats-layout/VtsStatsLayout.vue'
import { type PoolHostStats, usePoolStatsCharts } from '@core/composables/stats-charts/pool-stats-charts.composable.ts'
import type { XapiStatsGranularity } from '@vates/types/common'
import { differenceBy } from 'lodash-es'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

usePageTitleStore().setTitle(useI18n().t('stats'))

const granularity = ref<XapiStatsGranularity>(GRANULARITY.Seconds)

const views = ref<StatsChartViews>({})

const { getStats, getByUuid, runningHosts, lastError, isReady: isHostStoreReady } = useHostStore().subscribe()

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

const loading = computed(
  () =>
    !isHostStoreReady.value ||
    !areHostMetricsReady.value ||
    stats.value.some(stat => stat.stats === undefined && !stat.hasError)
)

const hasError = computed(() => stats.value.length > 0 && stats.value.every(stat => stat.hasError))

const hostsStats = computed<PoolHostStats[]>(() =>
  stats.value.flatMap(({ id, response }) => (response === undefined ? [] : [{ id, stats: response }]))
)

const charts = usePoolStatsCharts(hostsStats, id => getByUuid(id as XenApiHost['uuid'])?.name_label ?? id, views)
</script>
