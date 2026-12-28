<template>
  <div class="scroll-container">
    <div class="dashboard" :class="{ mobile: uiStore.isSmall, admin: isAdmin }">
      <div class="quick-info">
        <HostDashboardQuickInfo :host />
        <VdfUnenforcedAlert :pool-id="host.$pool" :host-id="host.id" />
      </div>
      <div v-if="!isRunning" class="offline-hero-container">
        <VtsObjectOffHero type="host" />
      </div>
      <template v-else>
        <template v-if="isAdmin">
          <DashboardAlarms
            class="alarms"
            :alarms="hostAlarms"
            :is-ready="areHostAlarmsReady"
            :has-error="hasHostAlarmFetchError"
          />
          <HostDashboardPatches class="patches" :host />
          <HostDashboardVmsStatus class="vms-status" :host />
          <HostDashboardRamProvisioning class="ram-provisioning" :host />
          <HostDashboardCpuProvisioning class="cpu-provisioning" :host />
        </template>
        <template v-if="data">
          <HostDashboardCpuUsageChart class="cpu-usage-chart" :data :loading="isFetching" :error />
          <HostDashboardRamUsageChart class="ram-usage-chart" :data :loading="isFetching" :error />
          <HostDashboardNetworkUsageChart class="network-usage-chart" :data :loading="isFetching" :error />
          <HostDashboardLoadAverageChart class="load-average-chart" :data :loading="isFetching" :error />
        </template>
      </template>
    </div>
  </div>
</template>

<script lang="ts" setup>
import DashboardAlarms from '@/modules/alarm/components/DashboardAlarms.vue'
import HostDashboardCpuProvisioning from '@/modules/host/components/dashboard/HostDashboardCpuProvisioning.vue'
import HostDashboardCpuUsageChart from '@/modules/host/components/dashboard/HostDashboardCpuUsageChart.vue'
import HostDashboardLoadAverageChart from '@/modules/host/components/dashboard/HostDashboardLoadAverageChart.vue'
import HostDashboardNetworkUsageChart from '@/modules/host/components/dashboard/HostDashboardNetworkUsageChart.vue'
import HostDashboardPatches from '@/modules/host/components/dashboard/HostDashboardPatches.vue'
import HostDashboardQuickInfo from '@/modules/host/components/dashboard/HostDashboardQuickInfo.vue'
import HostDashboardRamProvisioning from '@/modules/host/components/dashboard/HostDashboardRamProvisioning.vue'
import HostDashboardRamUsageChart from '@/modules/host/components/dashboard/HostDashboardRamUsageChart.vue'
import HostDashboardVmsStatus from '@/modules/host/components/dashboard/HostDashboardVmsStatus.vue'
import { useXoHostAlarmsCollection } from '@/modules/host/remote-resources/use-xo-host-alarms-collection.ts'
import type { FrontXoHost } from '@/modules/host/remote-resources/use-xo-host-collection.ts'
import { isHostRunning } from '@/modules/host/utils/xo-host.util.ts'
import { useCurrentUserPrivileges } from '@/modules/user/composables/use-current-user-privileges.composable.ts'
import VdfUnenforcedAlert from '@/modules/vdf/components/VdfUnenforcedAlert.vue'
import { useFetchStats } from '@/shared/composables/fetch-stats.composable.ts'
import { GRANULARITY } from '@/shared/utils/rest-api-stats.ts'
import VtsObjectOffHero from '@core/components/object-off-hero/VtsObjectOffHero.vue'
import { useUiStore } from '@core/stores/ui.store.ts'
import { computed } from 'vue'

const { host } = defineProps<{
  host: FrontXoHost
}>()

const isRunning = computed(() => isHostRunning(host))

const { data, isFetching, error } = useFetchStats(
  'host',
  () => (isRunning.value ? host.id : undefined),
  GRANULARITY.Hours
)

const { isAdmin } = useCurrentUserPrivileges()

const { hostAlarms, areHostAlarmsReady, hasHostAlarmFetchError } = useXoHostAlarmsCollection(
  { isEnabled: isAdmin },
  () => host.id
)

const uiStore = useUiStore()
</script>

<style lang="postcss" scoped>
.scroll-container {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
}

.dashboard {
  display: grid;
  margin: 0.8rem;
  gap: 0.8rem;
  grid-template-columns: repeat(8, 1fr);
  grid-template-areas:
    'quick-info quick-info quick-info quick-info quick-info quick-info quick-info quick-info'
    'cpu-usage-chart cpu-usage-chart ram-usage-chart ram-usage-chart network-usage-chart network-usage-chart load-average-chart load-average-chart'
    'offline-hero-container offline-hero-container offline-hero-container offline-hero-container offline-hero-container offline-hero-container offline-hero-container offline-hero-container';

  .quick-info {
    display: flex;
    flex-direction: column;
    gap: 0.8rem;
    grid-area: quick-info;
  }

  .alarms {
    grid-area: alarms;
    max-height: 46.2rem;
  }

  .patches {
    grid-area: patches;
  }

  .offline-hero-container {
    grid-area: offline-hero-container;
  }

  .vms-status {
    grid-area: vms-status;
  }

  .cpu-provisioning {
    grid-area: cpu-provisioning;
  }

  .ram-provisioning {
    grid-area: ram-provisioning;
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

  .load-average-chart {
    grid-area: load-average-chart;
  }

  &.admin {
    grid-template-areas:
      'quick-info quick-info quick-info quick-info quick-info quick-info quick-info quick-info'
      'alarms alarms alarms alarms alarms patches patches patches'
      'vms-status vms-status ram-provisioning ram-provisioning ram-provisioning cpu-provisioning cpu-provisioning cpu-provisioning'
      'cpu-usage-chart cpu-usage-chart ram-usage-chart ram-usage-chart network-usage-chart network-usage-chart load-average-chart load-average-chart'
      'offline-hero-container offline-hero-container offline-hero-container offline-hero-container offline-hero-container offline-hero-container offline-hero-container offline-hero-container';
  }

  &.mobile {
    display: flex;
    flex-direction: column;
    gap: 0.8rem;
  }
}
</style>
