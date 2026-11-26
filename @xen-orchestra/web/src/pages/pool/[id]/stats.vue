<template>
  <div class="stats">
    <VtsStatsPeriodDropdown v-model:granularity="granularity" />
    <VtsStatsCharts v-model:views="views" :charts :granularity :loading="data === null" :error="!!error" />
  </div>
</template>

<script lang="ts" setup>
import { useXoHostCollection } from '@/modules/host/remote-resources/use-xo-host-collection.ts'
import type { FrontXoPool } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import { useFetchStats } from '@/shared/composables/fetch-stats.composable.ts'
import type { StatsChartViews } from '@core/composables/stats-charts/stats-chart-builders.composable.ts'
import VtsStatsCharts from '@core/components/stats-charts/VtsStatsCharts.vue'
import VtsStatsPeriodDropdown from '@core/components/stats-period-dropdown/VtsStatsPeriodDropdown.vue'
import { type PoolHostStats, usePoolStatsCharts } from '@core/composables/stats-charts/pool-stats-charts.composable.ts'
import type { XoHost } from '@vates/types'
import type { XapiHostStats, XapiStatsGranularity } from '@vates/types/common'
import { isEqual } from 'lodash-es'
import { computed, ref } from 'vue'

const { pool } = defineProps<{
  pool: FrontXoPool
}>()

const granularity = ref<XapiStatsGranularity>('seconds')

const views = ref<StatsChartViews>({})

const { getHostById } = useXoHostCollection()

const { data, error } = useFetchStats('pool', () => pool.id, granularity)

// The host collection changes with any field of any host: the previous names are kept when they are the same, so that
// the charts are only rebuilt with new stats
const hostNames = computed<Record<XoHost['id'], string>>(previousNames => {
  const names = Object.fromEntries(
    Object.keys(data.value ?? {}).map(hostId => [hostId, getHostById(hostId as XoHost['id'])?.name_label ?? hostId])
  )

  return previousNames !== undefined && isEqual(names, previousNames) ? previousNames : names
})

const poolHostsStats = computed<PoolHostStats[]>(() =>
  Object.entries(data.value ?? {})
    // Halted hosts come with an `error` instead of stats
    .filter((entry): entry is [XoHost['id'], XapiHostStats] => !('error' in entry[1]))
    .map(([hostId, stats]) => ({ id: hostId, name: hostNames.value[hostId], stats }))
)

const charts = usePoolStatsCharts(poolHostsStats, views)
</script>

<style lang="postcss" scoped>
.stats {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 0.8rem;
  min-height: 0;
  padding: 0.8rem;
  overflow-y: auto;
}
</style>
