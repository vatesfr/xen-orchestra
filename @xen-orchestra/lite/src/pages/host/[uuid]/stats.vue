<template>
  <VtsStatsLayout v-model:granularity="granularity">
    <template v-if="!canShowStats" #hero>
      <VtsStateHero v-if="!areHostMetricsReady" format="page" type="busy" size="large" />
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
import VtsObjectOffHero from '@core/components/object-off-hero/VtsObjectOffHero.vue'
import VtsStateHero from '@core/components/state-hero/VtsStateHero.vue'
import VtsStatsCharts from '@core/components/stats-charts/VtsStatsCharts.vue'
import VtsStatsLayout from '@core/components/stats-layout/VtsStatsLayout.vue'
import { useHostStatsCharts } from '@core/composables/stats-charts/host-stats-charts.composable.ts'
import { useStatsSettings } from '@core/composables/stats-charts/stats-settings.composable.ts'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'

const { t } = useI18n()

usePageTitleStore().setTitle(t('stats'))

const route = useRoute<'/host/[uuid]/stats'>()

const { getByUuid, getStats, lastError } = useHostStore().subscribe()

const host = computed(() => getByUuid(route.params.uuid as XenApiHost['uuid']))

const { isHostRunning, isReady: areHostMetricsReady } = useHostMetricsStore().subscribe()

const canShowStats = computed(() => areHostMetricsReady.value && host.value !== undefined && isHostRunning(host.value))

const { granularity, views } = useStatsSettings()

const { response: hostStats, hasError } = useObjectStats<XenApiHost>(
  getStats,
  () => (canShowStats.value ? host.value : undefined),
  granularity
)

const charts = useHostStatsCharts(hostStats, views)
</script>
