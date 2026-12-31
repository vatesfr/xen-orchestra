<template>
  <VtsStatsLayout v-model:granularity="granularity">
    <VtsStatsCharts v-model:views="views" :charts :granularity :loading="data === null" :error="hasError" />
  </VtsStatsLayout>
</template>

<script lang="ts" setup>
import { useXoHostCollection } from '@/modules/host/remote-resources/use-xo-host-collection.ts'
import type { FrontXoPool } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import { useFetchStats } from '@/shared/composables/fetch-stats.composable.ts'
import type { PoolHostStats } from '@core/types/stats-chart.ts'
import VtsStatsCharts from '@core/components/stats-charts/VtsStatsCharts.vue'
import VtsStatsLayout from '@core/components/stats-layout/VtsStatsLayout.vue'
import { usePoolStatsCharts } from '@core/composables/stats-charts/pool-stats-charts.composable.ts'
import { useStatsSettings } from '@core/composables/stats-charts/stats-settings.composable.ts'
import type { XoHost } from '@vates/types'
import type { XapiHostStats } from '@vates/types/common'
import { computed } from 'vue'

const { pool } = defineProps<{
  pool: FrontXoPool
}>()

const { granularity, views } = useStatsSettings()

const { getHostById } = useXoHostCollection()

const { data, error } = useFetchStats('pool', () => pool.id, granularity)

const poolHostsStats = computed<PoolHostStats<XoHost['id']>[]>(() =>
  Object.entries(data.value ?? {})
    .filter((entry): entry is [XoHost['id'], XapiHostStats] => !('error' in entry[1]))
    .map(([hostId, stats]) => ({ id: hostId, stats }))
)

const hasError = computed(() => {
  if (error.value) {
    return true
  }

  const allHostsStats = Object.values(data.value ?? {})

  return allHostsStats.length > 0 && allHostsStats.every(hostStats => 'error' in hostStats)
})

const charts = usePoolStatsCharts(poolHostsStats, hostId => getHostById(hostId)?.name_label ?? hostId, views)
</script>
