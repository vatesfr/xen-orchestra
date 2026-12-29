<template>
  <VtsStateHero v-if="vm === undefined" format="page" type="not-found" size="large">
    {{ t('object-not-found', { id }) }}
  </VtsStateHero>
  <div v-else class="scroll-container">
    <div class="vm-dashboard-view" :class="{ mobile: uiStore.isSmall }">
      <VmDashboardQuickInfo class="quick-info" :vm />
      <div v-if="!isVmRunning" class="offline-hero-container">
        <VtsObjectOffHero :type="offHeroType" />
      </div>
      <template v-else>
        <VmDashboardCpuUsageChart class="cpu-usage-chart" :data :error="!!lastError" :loading="isFetching" />
        <VmDashboardRamUsageChart class="ram-usage-chart" :data :error="!!lastError" :loading="isFetching" />
        <VmDashboardNetworkUsageChart class="network-usage-chart" :data :error="!!lastError" :loading="isFetching" />
        <VmDashboardVdiUsageChart class="vdi-usage-chart" :data :error="!!lastError" :loading="isFetching" />
      </template>
    </div>
  </div>
</template>

<script lang="ts" setup>
import VmDashboardCpuUsageChart from '@/components/vm/dashboard/VmDashboardCpuUsageChart.vue'
import VmDashboardNetworkUsageChart from '@/components/vm/dashboard/VmDashboardNetworkUsageChart.vue'
import VmDashboardQuickInfo from '@/components/vm/dashboard/VmDashboardQuickInfo.vue'
import VmDashboardRamUsageChart from '@/components/vm/dashboard/VmDashboardRamUsageChart.vue'
import VmDashboardVdiUsageChart from '@/components/vm/dashboard/VmDashboardVdiUsageChart.vue'
import { useObjectStats } from '@/composables/object-stats.composable.ts'
import { GRANULARITY } from '@/libs/xapi-stats.ts'
import { VM_POWER_STATE } from '@/libs/xen-api/xen-api.enums.ts'
import type { XenApiVm } from '@/libs/xen-api/xen-api.types.ts'
import { usePageTitleStore } from '@/stores/page-title.store.ts'
import { useVmStore } from '@/stores/xen-api/vm.store.ts'
import VtsObjectOffHero from '@core/components/object-off-hero/VtsObjectOffHero.vue'
import VtsStateHero from '@core/components/state-hero/VtsStateHero.vue'
import { useUiStore } from '@core/stores/ui.store.ts'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'

const { t } = useI18n()

usePageTitleStore().setTitle(t('dashboard'))

const route = useRoute<'/vm/[uuid]/dashboard'>()

const id = computed(() => route.params.uuid as XenApiVm['uuid'])

const { getByUuid, getStats: getVmStats, isFetching, lastError } = useVmStore().subscribe()

const vm = computed(() => getByUuid(id.value))

const isVmRunning = computed(() => vm.value?.power_state === VM_POWER_STATE.RUNNING)

const offHeroType = computed(() => (vm.value?.power_state === VM_POWER_STATE.PAUSED ? 'paused-vm' : 'vm'))

const uiStore = useUiStore()

const { response, timestampStart } = useObjectStats<XenApiVm>(
  getVmStats,
  () => (isVmRunning.value ? vm.value : undefined),
  GRANULARITY.Hours
)

const data = computed(() => ({ stats: response.value?.stats, timestampStart: timestampStart.value }))
</script>

<style lang="postcss" scoped>
.scroll-container {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
}

.vm-dashboard-view {
  display: grid;
  margin: 0.8rem;
  gap: 0.8rem;
  grid-template-columns: repeat(8, 1fr);
  grid-template-areas:
    'quick-info quick-info quick-info quick-info quick-info quick-info quick-info quick-info'
    'cpu-usage-chart cpu-usage-chart ram-usage-chart ram-usage-chart network-usage-chart network-usage-chart vdi-usage-chart vdi-usage-chart'
    'offline-hero-container offline-hero-container offline-hero-container offline-hero-container offline-hero-container offline-hero-container offline-hero-container offline-hero-container';

  .quick-info {
    grid-area: quick-info;
  }

  .offline-hero-container {
    grid-area: offline-hero-container;
  }

  .cpu-usage-chart {
    grid-area: cpu-usage-chart;
  }

  .ram-usage-chart {
    grid-area: ram-usage-chart;
  }

  .network-usage-chart {
    grid-area: network-usage-chart;
  }

  .vdi-usage-chart {
    grid-area: vdi-usage-chart;
  }

  &.mobile {
    display: flex;
    flex-direction: column;
    gap: 0.8rem;
  }
}
</style>
