<template>
  <VtsStatsLayout v-model:granularity="granularity">
    <template v-if="!isHostRunning" #hero>
      <VtsObjectOffHero type="host" />
    </template>
    <VtsStatsCharts v-model:views="views" :charts :granularity :loading="data === null" :error="!!error" />
  </VtsStatsLayout>
</template>

<script lang="ts" setup>
import type { FrontXoHost } from '@/modules/host/remote-resources/use-xo-host-collection.ts'
import { useFetchStats } from '@/shared/composables/fetch-stats.composable.ts'
import { GRANULARITY } from '@/shared/utils/rest-api-stats.ts'
import type { StatsChartViews } from '@core/types/stats-chart.ts'
import VtsObjectOffHero from '@core/components/object-off-hero/VtsObjectOffHero.vue'
import VtsStatsCharts from '@core/components/stats-charts/VtsStatsCharts.vue'
import VtsStatsLayout from '@core/components/stats-layout/VtsStatsLayout.vue'
import { useHostStatsCharts } from '@core/composables/stats-charts/host-stats-charts.composable.ts'
import { HOST_POWER_STATE } from '@vates/types'
import type { XapiStatsGranularity } from '@vates/types/common'
import { computed, ref } from 'vue'

const { host } = defineProps<{
  host: FrontXoHost
}>()

const granularity = ref<XapiStatsGranularity>(GRANULARITY.Seconds)

const views = ref<StatsChartViews>({})

const isHostRunning = computed(() => host.power_state === HOST_POWER_STATE.RUNNING)

const { data, error } = useFetchStats('host', () => (isHostRunning.value ? host.id : undefined), granularity)

const charts = useHostStatsCharts(() => data.value ?? undefined, views)
</script>
