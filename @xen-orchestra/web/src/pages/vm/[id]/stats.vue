<template>
  <div class="stats">
    <VtsStateHero v-if="!isVmActive" format="page" type="offline" size="large" horizontal>
      <span>{{ t('all-quiet-launchpad') }}</span>
      <span class="title typo-h1">{{ t('vm-shutdown') }}</span>
      <div class="description typo-body-bold">
        <span>{{ t('vm-off') }}</span>
        <span>{{ t('start-vm') }}</span>
      </div>
    </VtsStateHero>
    <template v-else>
      <VtsStatsPeriodDropdown v-model:granularity="granularity" />
      <VtsStatsCharts v-model:views="views" :charts :granularity :loading="data === null" :error="!!error" />
    </template>
  </div>
</template>

<script lang="ts" setup>
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { useFetchStats } from '@/shared/composables/fetch-stats.composable.ts'
import type { StatsChartViews } from '@core/composables/stats-charts/stats-chart-builders.composable.ts'
import VtsStateHero from '@core/components/state-hero/VtsStateHero.vue'
import VtsStatsCharts from '@core/components/stats-charts/VtsStatsCharts.vue'
import VtsStatsPeriodDropdown from '@core/components/stats-period-dropdown/VtsStatsPeriodDropdown.vue'
import { useVmStatsCharts } from '@core/composables/stats-charts/vm-stats-charts.composable.ts'
import { VM_POWER_STATE } from '@vates/types'
import type { XapiStatsGranularity } from '@vates/types/common'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'

const { vm } = defineProps<{
  vm: FrontXoVm
}>()

const { t } = useI18n()

const granularity = ref<XapiStatsGranularity>('seconds')

const views = ref<StatsChartViews>({})

// A paused VM is still on its host, which keeps recording its stats
const isVmActive = computed(() => vm.power_state === VM_POWER_STATE.RUNNING || vm.power_state === VM_POWER_STATE.PAUSED)

// Halted and suspended VMs have no stats to fetch
const { data, error } = useFetchStats('vm', () => (isVmActive.value ? vm.id : undefined), granularity)

const charts = useVmStatsCharts(() => data.value ?? undefined, views)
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
