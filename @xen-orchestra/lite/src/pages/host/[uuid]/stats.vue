<template>
  <div class="stats">
    <VtsStateHero v-if="host === undefined" format="page" type="not-found" size="large">
      {{ t('object-not-found', { id: route.params.uuid }) }}
    </VtsStateHero>
    <!-- The power state is unknown until the host metrics are loaded -->
    <VtsStateHero v-else-if="!areHostMetricsReady" format="page" type="busy" size="large" />
    <VtsStateHero v-else-if="!isHostRunning" format="page" type="offline" size="large" horizontal>
      <span>{{ t('engines-off') }}</span>
      <span class="title typo-h1">{{ t('host-off') }}</span>
      <div class="description typo-body-bold">
        <span>{{ t('host-currently-shutdown') }}</span>
        <span>{{ t('start-host') }}</span>
      </div>
    </VtsStateHero>
    <template v-else>
      <VtsStatsPeriodDropdown v-model:granularity="granularity" />
      <HostStatsCharts :key="`${host.uuid}-${granularity}`" v-model:views="views" :host :granularity />
    </template>
  </div>
</template>

<script lang="ts" setup>
import HostStatsCharts from '@/components/host/HostStatsCharts.vue'
import type { XenApiHost } from '@/libs/xen-api/xen-api.types.ts'
import { usePageTitleStore } from '@/stores/page-title.store.ts'
import { useHostMetricsStore } from '@/stores/xen-api/host-metrics.store.ts'
import { useHostStore } from '@/stores/xen-api/host.store.ts'
import type { StatsChartViews } from '@core/composables/stats-charts/stats-chart-builders.composable.ts'
import VtsStateHero from '@core/components/state-hero/VtsStateHero.vue'
import VtsStatsPeriodDropdown from '@core/components/stats-period-dropdown/VtsStatsPeriodDropdown.vue'
import { HOST_POWER_STATE } from '@vates/types'
import type { XapiStatsGranularity } from '@vates/types/common'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'

const { t } = useI18n()

usePageTitleStore().setTitle(t('stats'))

const route = useRoute<'/host/[uuid]/stats'>()

const { getByUuid } = useHostStore().subscribe()

const host = computed(() => getByUuid(route.params.uuid as XenApiHost['uuid']))

const { getHostPowerState, isReady: areHostMetricsReady } = useHostMetricsStore().subscribe()

// As in XO 6, a host whose state is unknown (e.g. disconnected) is shown as off: it has no stats to show
const isHostRunning = computed(() => getHostPowerState(host.value) === HOST_POWER_STATE.RUNNING)

const granularity = ref<XapiStatsGranularity>('seconds')

const views = ref<StatsChartViews>({})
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

  .title {
    color: var(--color-neutral-txt-primary);
  }

  .description {
    display: flex;
    flex-direction: column;
    gap: 1.4rem;
    color: var(--color-neutral-txt-secondary);
  }
}
</style>
