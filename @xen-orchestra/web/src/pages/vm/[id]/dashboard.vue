<template>
  <div class="scroll-container">
    <div class="dashboard" :class="{ mobile: uiStore.isSmall, admin: isAdmin }">
      <VmDashboardQuickInfo class="quick-info" :vm />
      <div v-if="!isRunning" class="offline-hero-container">
        <VtsObjectOffHero :type="offHeroType" />
      </div>
      <template v-else>
        <template v-if="isAdmin">
          <VmDashboardBackupRuns class="backup-runs" :vm-id="vm.id" :vm-dashboard :has-error />
          <VmDashboardBackupArchives class="backup-archives" :vm-dashboard :has-error />
          <VmDashboardBackupReplication class="backup-replication" :vm-dashboard :has-error />
          <DashboardAlarms
            class="alarms"
            :alarms="vmAlarms"
            :is-ready="areVmAlarmsReady"
            :has-error="hasVmAlarmFetchError"
          />
        </template>
        <template v-if="data">
          <VmDashboardCpuUsageChart class="cpu-usage-chart" :data :error :loading="isFetching" />
          <VmDashboardRamUsageChart class="ram-usage-chart" :data :error :loading="isFetching" />
          <VmDashboardNetworkUsageChart class="network-usage-chart" :data :error :loading="isFetching" />
          <VmDashboardVdiUsageChart class="vdi-usage-chart" :data :error :loading="isFetching" />
        </template>
      </template>
    </div>
  </div>
</template>

<script lang="ts" setup>
import DashboardAlarms from '@/modules/alarm/components/DashboardAlarms.vue'
import { useCurrentUserPrivileges } from '@/modules/user/composables/use-current-user-privileges.composable.ts'
import VmDashboardBackupArchives from '@/modules/vm/components/dashboard/VmDashboardBackupArchives.vue'
import VmDashboardBackupReplication from '@/modules/vm/components/dashboard/VmDashboardBackupReplication.vue'
import VmDashboardBackupRuns from '@/modules/vm/components/dashboard/VmDashboardBackupRuns.vue'
import VmDashboardCpuUsageChart from '@/modules/vm/components/dashboard/VmDashboardCpuUsageChart.vue'
import VmDashboardNetworkUsageChart from '@/modules/vm/components/dashboard/VmDashboardNetworkUsageChart.vue'
import VmDashboardQuickInfo from '@/modules/vm/components/dashboard/VmDashboardQuickInfo.vue'
import VmDashboardRamUsageChart from '@/modules/vm/components/dashboard/VmDashboardRamUsageChart.vue'
import VmDashboardVdiUsageChart from '@/modules/vm/components/dashboard/VmDashboardVdiUsageChart.vue'
import { useXoVmAlarmsCollection } from '@/modules/vm/remote-resources/use-xo-vm-alarms-collection.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { useXoVmDashboard } from '@/modules/vm/remote-resources/use-xo-vm-dashboard.ts'
import { isVmRunning } from '@/modules/vm/utils/xo-vm.util.ts'
import { useFetchStats } from '@/shared/composables/fetch-stats.composable.ts'
import { GRANULARITY } from '@/shared/utils/rest-api-stats.ts'
import VtsObjectOffHero from '@core/components/object-off-hero/VtsObjectOffHero.vue'
import { useUiStore } from '@core/stores/ui.store.ts'
import { VM_POWER_STATE } from '@vates/types'
import { computed } from 'vue'

const { vm } = defineProps<{
  vm: FrontXoVm
}>()

const isRunning = computed(() => isVmRunning(vm))

const offHeroType = computed(() => (vm.power_state === VM_POWER_STATE.PAUSED ? 'paused-vm' : 'vm'))

const { data, isFetching, error } = useFetchStats('vm', () => (isRunning.value ? vm.id : undefined), GRANULARITY.Hours)

const { isAdmin } = useCurrentUserPrivileges()

const { vmDashboard, hasError } = useXoVmDashboard({ isEnabled: isAdmin }, () => vm.id)

const { vmAlarms, areVmAlarmsReady, hasVmAlarmFetchError } = useXoVmAlarmsCollection(
  { isEnabled: isAdmin },
  () => vm.id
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
    'cpu-usage-chart cpu-usage-chart ram-usage-chart ram-usage-chart network-usage-chart network-usage-chart vdi-usage-chart vdi-usage-chart'
    'offline-hero-container offline-hero-container offline-hero-container offline-hero-container offline-hero-container offline-hero-container offline-hero-container offline-hero-container';

  .quick-info {
    grid-area: quick-info;
  }

  .alarms {
    grid-area: alarms;
    max-height: 46.2rem;
  }

  .backup-runs {
    grid-area: backup-runs;
  }

  .backup-archives {
    grid-area: backup-archives;
  }

  .backup-replication {
    grid-area: backup-replication;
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

  &.admin {
    grid-template-areas:
      'quick-info quick-info quick-info quick-info quick-info quick-info quick-info quick-info'
      'backup-runs backup-runs backup-runs backup-runs backup-archives backup-archives backup-archives backup-archives'
      'backup-replication backup-replication backup-replication alarms alarms alarms alarms alarms'
      'cpu-usage-chart cpu-usage-chart ram-usage-chart ram-usage-chart network-usage-chart network-usage-chart vdi-usage-chart vdi-usage-chart'
      'offline-hero-container offline-hero-container offline-hero-container offline-hero-container offline-hero-container offline-hero-container offline-hero-container offline-hero-container';
  }

  &.mobile {
    display: flex;
    flex-direction: column;
    gap: 0.8rem;
  }
}
</style>
