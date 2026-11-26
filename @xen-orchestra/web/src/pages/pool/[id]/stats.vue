<template>
  <VtsStatsLayout v-model:granularity="granularity">
    <VtsStatsCharts v-model:views="views" :charts :granularity :loading="data === null" :error="!!error" />
  </VtsStatsLayout>
</template>

<script lang="ts" setup>
import { useXoHostCollection } from '@/modules/host/remote-resources/use-xo-host-collection.ts'
import type { FrontXoPool } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import { useFetchStats } from '@/shared/composables/fetch-stats.composable.ts'
import { GRANULARITY } from '@/shared/utils/rest-api-stats.ts'
import type { StatsChartViews } from '@core/types/stats-chart.ts'
import VtsStatsCharts from '@core/components/stats-charts/VtsStatsCharts.vue'
import VtsStatsLayout from '@core/components/stats-layout/VtsStatsLayout.vue'
import { type PoolHostStats, usePoolStatsCharts } from '@core/composables/stats-charts/pool-stats-charts.composable.ts'
import type { XoHost } from '@vates/types'
import type { XapiHostStats, XapiStatsGranularity } from '@vates/types/common'
import { computed, ref } from 'vue'

const { pool } = defineProps<{
  pool: FrontXoPool
}>()

const granularity = ref<XapiStatsGranularity>(GRANULARITY.Seconds)

const views = ref<StatsChartViews>({})

const { getHostById } = useXoHostCollection()

const { data, error } = useFetchStats('pool', () => pool.id, granularity)

const poolHostsStats = computed<PoolHostStats[]>(() =>
  Object.entries(data.value ?? {})
    .filter((entry): entry is [XoHost['id'], XapiHostStats] => !('error' in entry[1]))
    .map(([hostId, stats]) => ({ id: hostId, stats }))
)

const charts = usePoolStatsCharts(
  poolHostsStats,
  hostId => getHostById(hostId as XoHost['id'])?.name_label ?? hostId,
  views
)
</script>
