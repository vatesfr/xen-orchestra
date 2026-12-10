<template>
  <VtsStatsLayout v-model:granularity="granularity">
    <VtsStatsCharts v-model:views="views" :charts :granularity :loading="data === null" :error="!!error" />
  </VtsStatsLayout>
</template>

<script lang="ts" setup>
import { useXoHostCollection } from '@/modules/host/remote-resources/use-xo-host-collection.ts'
import type { FrontXoPool } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import { useFetchStats } from '@/shared/composables/fetch-stats.composable.ts'
import type { StatsChartViews } from '@core/composables/stats-charts/stats-chart-builders.composable.ts'
import VtsStatsCharts from '@core/components/stats-charts/VtsStatsCharts.vue'
import VtsStatsLayout from '@core/components/stats-layout/VtsStatsLayout.vue'
import { type PoolHostStats, usePoolStatsCharts } from '@core/composables/stats-charts/pool-stats-charts.composable.ts'
import { keepIfEqual } from '@core/utils/keep-if-equal.util.ts'
import type { XoHost } from '@vates/types'
import type { XapiHostStats, XapiStatsGranularity } from '@vates/types/common'
import { computed, ref } from 'vue'

const { pool } = defineProps<{
  pool: FrontXoPool
}>()

const granularity = ref<XapiStatsGranularity>('seconds')

const views = ref<StatsChartViews>({})

const { getHostById } = useXoHostCollection()

const { data, error } = useFetchStats('pool', () => pool.id, granularity)

const hostNames = computed<Record<XoHost['id'], string>>(previousNames =>
  keepIfEqual(
    previousNames,
    Object.fromEntries(
      Object.keys(data.value ?? {}).map(hostId => [hostId, getHostById(hostId as XoHost['id'])?.name_label ?? hostId])
    )
  )
)

const poolHostsStats = computed<PoolHostStats[]>(() =>
  Object.entries(data.value ?? {})
    .filter((entry): entry is [XoHost['id'], XapiHostStats] => !('error' in entry[1]))
    .map(([hostId, stats]) => ({ id: hostId, name: hostNames.value[hostId], stats }))
)

const charts = usePoolStatsCharts(poolHostsStats, views)
</script>
