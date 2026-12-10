<template>
  <VtsStatsLayout v-model:granularity="granularity">
    <template v-if="!canShowStats" #hero>
      <VtsStateHero v-if="host === undefined" format="page" type="not-found" size="large">
        {{ t('object-not-found', { id: route.params.uuid }) }}
      </VtsStateHero>
      <VtsStateHero v-else-if="!areHostMetricsReady" format="page" type="busy" size="large" />
      <VtsObjectOffHero v-else type="host" />
    </template>
    <VtsStatsCharts
      v-model:views="views"
      :charts
      :granularity
      :loading="hostStats === undefined"
      :error="hasError || !!lastError"
    />
  </VtsStatsLayout>
</template>

<script lang="ts" setup>
import { useObjectStats } from '@/composables/object-stats.composable.ts'
import type { XenApiHost } from '@/libs/xen-api/xen-api.types.ts'
import { usePageTitleStore } from '@/stores/page-title.store.ts'
import { useHostMetricsStore } from '@/stores/xen-api/host-metrics.store.ts'
import { useHostStore } from '@/stores/xen-api/host.store.ts'
import type { StatsChartViews } from '@core/composables/stats-charts/stats-chart-builders.composable.ts'
import VtsObjectOffHero from '@core/components/object-off-hero/VtsObjectOffHero.vue'
import VtsStateHero from '@core/components/state-hero/VtsStateHero.vue'
import VtsStatsCharts from '@core/components/stats-charts/VtsStatsCharts.vue'
import VtsStatsLayout from '@core/components/stats-layout/VtsStatsLayout.vue'
import { useHostStatsCharts } from '@core/composables/stats-charts/host-stats-charts.composable.ts'
import { HOST_POWER_STATE } from '@vates/types'
import type { XapiStatsGranularity } from '@vates/types/common'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'

const { t } = useI18n()

usePageTitleStore().setTitle(t('stats'))

const route = useRoute<'/host/[uuid]/stats'>()

const { getByUuid, getStats, lastError } = useHostStore().subscribe()

const host = computed(() => getByUuid(route.params.uuid as XenApiHost['uuid']))

const { getHostPowerState, isReady: areHostMetricsReady } = useHostMetricsStore().subscribe()

const canShowStats = computed(
  () => areHostMetricsReady.value && getHostPowerState(host.value) === HOST_POWER_STATE.RUNNING
)

const granularity = ref<XapiStatsGranularity>('seconds')

const views = ref<StatsChartViews>({})

const { stats: hostStats, hasError } = useObjectStats<XenApiHost>(
  getStats,
  () => (canShowStats.value ? host.value : undefined),
  granularity
)

const charts = useHostStatsCharts(hostStats, views)
</script>
