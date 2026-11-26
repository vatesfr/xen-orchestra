<template>
  <VtsStatsLayout v-model:granularity="granularity">
    <template v-if="!canShowStats" #hero>
      <VtsStateHero v-if="vm === undefined" format="page" type="not-found" size="large">
        {{ t('object-not-found', { id: route.params.uuid }) }}
      </VtsStateHero>
      <VtsObjectOffHero v-else-if="!isVmActive" type="vm" />
      <VtsStateHero v-else format="page" type="busy" size="large" />
    </template>
    <VtsStatsCharts
      v-model:views="views"
      :charts
      :granularity
      :loading="vmStats === undefined"
      :error="hasError || !!lastError"
    />
  </VtsStatsLayout>
</template>

<script lang="ts" setup>
import { useObjectStats } from '@/composables/object-stats.composable.ts'
import { ACTIVE_STATES } from '@/libs/utils.ts'
import type { XenApiVm } from '@/libs/xen-api/xen-api.types.ts'
import { usePageTitleStore } from '@/stores/page-title.store.ts'
import { useHostStore } from '@/stores/xen-api/host.store.ts'
import { useVmStore } from '@/stores/xen-api/vm.store.ts'
import type { StatsChartViews } from '@core/composables/stats-charts/stats-chart-builders.composable.ts'
import VtsObjectOffHero from '@core/components/object-off-hero/VtsObjectOffHero.vue'
import VtsStateHero from '@core/components/state-hero/VtsStateHero.vue'
import VtsStatsCharts from '@core/components/stats-charts/VtsStatsCharts.vue'
import VtsStatsLayout from '@core/components/stats-layout/VtsStatsLayout.vue'
import { useVmStatsCharts } from '@core/composables/stats-charts/vm-stats-charts.composable.ts'
import type { XapiStatsGranularity } from '@vates/types/common'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'

const { t } = useI18n()

usePageTitleStore().setTitle(t('stats'))

const route = useRoute<'/vm/[uuid]/stats'>()

const { getByUuid, getStats, lastError } = useVmStore().subscribe()

// The VM store needs the hosts to fetch the stats from the host the VM runs on
const { isReady: areHostsReady } = useHostStore().subscribe()

const vm = computed(() => getByUuid(route.params.uuid as XenApiVm['uuid']))

const isVmActive = computed(() => vm.value !== undefined && ACTIVE_STATES.has(vm.value.power_state))

const canShowStats = computed(() => isVmActive.value && areHostsReady.value)

const granularity = ref<XapiStatsGranularity>('seconds')

const views = ref<StatsChartViews>({})

const { stats: vmStats, hasError } = useObjectStats<XenApiVm>(
  getStats,
  () => (canShowStats.value ? vm.value : undefined),
  granularity
)

const charts = useVmStatsCharts(vmStats, views)
</script>
