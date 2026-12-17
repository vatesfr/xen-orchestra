<template>
  <VtsStatsLayout v-model:granularity="granularity">
    <VtsStatsCharts v-model:views="views" :charts :granularity :loading :error="hasError || !!lastError" />
  </VtsStatsLayout>
</template>

<script lang="ts" setup>
import useFetchStats from '@/composables/fetch-stats.composable.ts'
import { useRegisteredObjects } from '@/composables/registered-objects.composable.ts'
import type { XenApiHost } from '@/libs/xen-api/xen-api.types.ts'
import { usePageTitleStore } from '@/stores/page-title.store.ts'
import { useHostMetricsStore } from '@/stores/xen-api/host-metrics.store.ts'
import { useHostStore } from '@/stores/xen-api/host.store.ts'
import type { PoolHostStats } from '@core/types/stats-chart.ts'
import VtsStatsCharts from '@core/components/stats-charts/VtsStatsCharts.vue'
import VtsStatsLayout from '@core/components/stats-layout/VtsStatsLayout.vue'
import { usePoolStatsCharts } from '@core/composables/stats-charts/pool-stats-charts.composable.ts'
import { useStatsSettings } from '@core/composables/stats-charts/stats-settings.composable.ts'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

usePageTitleStore().setTitle(useI18n().t('stats'))

const { granularity, views } = useStatsSettings()

const { getStats, getByUuid, runningHosts, lastError, isReady: isHostStoreReady } = useHostStore().subscribe()

const { isReady: areHostMetricsReady } = useHostMetricsStore().subscribe()

const hostsFetchStats = useFetchStats<XenApiHost>(getStats, granularity)

const { stats } = hostsFetchStats

useRegisteredObjects(runningHosts, hostsFetchStats)

const loading = computed(
  () =>
    !isHostStoreReady.value ||
    !areHostMetricsReady.value ||
    stats.value.some(stat => stat.response === undefined && !stat.hasError)
)

const hasError = computed(() => stats.value.length > 0 && stats.value.every(stat => stat.hasError))

const hostsStats = computed<PoolHostStats<XenApiHost['uuid']>[]>(() =>
  stats.value.flatMap(({ id, response }) => (response === undefined ? [] : [{ id, stats: response }]))
)

const charts = usePoolStatsCharts(hostsStats, id => getByUuid(id)?.name_label ?? id, views)
</script>
