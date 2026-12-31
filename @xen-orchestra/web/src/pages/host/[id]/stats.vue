<template>
  <VtsStatsLayout v-model:granularity="granularity">
    <template v-if="!isRunning" #hero>
      <VtsObjectOffHero type="host" />
    </template>
    <VtsStatsCharts v-model:views="views" :charts :granularity :loading="data === null" :error="!!error" />
  </VtsStatsLayout>
</template>

<script lang="ts" setup>
import type { FrontXoHost } from '@/modules/host/remote-resources/use-xo-host-collection.ts'
import { isHostRunning } from '@/modules/host/utils/xo-host.util.ts'
import { useFetchStats } from '@/shared/composables/fetch-stats.composable.ts'
import VtsObjectOffHero from '@core/components/object-off-hero/VtsObjectOffHero.vue'
import VtsStatsCharts from '@core/components/stats-charts/VtsStatsCharts.vue'
import VtsStatsLayout from '@core/components/stats-layout/VtsStatsLayout.vue'
import { useHostStatsCharts } from '@core/composables/stats-charts/host-stats-charts.composable.ts'
import { useStatsSettings } from '@core/composables/stats-charts/stats-settings.composable.ts'
import { computed } from 'vue'

const { host } = defineProps<{
  host: FrontXoHost
}>()

const { granularity, views } = useStatsSettings()

const isRunning = computed(() => isHostRunning(host))

const { data, error } = useFetchStats('host', () => (isRunning.value ? host.id : undefined), granularity)

const charts = useHostStatsCharts(data, views)
</script>
