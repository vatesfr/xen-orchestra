<template>
  <div class="stats">
    <VtsStateHero v-if="!isHostRunning" format="page" type="offline" size="large" horizontal>
      <span>{{ t('engines-off') }}</span>
      <span class="title typo-h1">{{ t('host-off') }}</span>
      <div class="description typo-body-bold">
        <span>{{ t('host-currently-shutdown') }}</span>
        <span>{{ t('start-host') }}</span>
      </div>
    </VtsStateHero>
    <template v-else>
      <VtsStatsPeriodDropdown v-model:granularity="granularity" />
      <VtsStatsCharts v-model:views="views" :charts :granularity :loading="data === null" :error="!!error" />
    </template>
  </div>
</template>

<script lang="ts" setup>
import type { FrontXoHost } from '@/modules/host/remote-resources/use-xo-host-collection.ts'
import { useFetchStats } from '@/shared/composables/fetch-stats.composable.ts'
import type { StatsChartViews } from '@core/composables/stats-charts/stats-chart-builders.composable.ts'
import VtsStateHero from '@core/components/state-hero/VtsStateHero.vue'
import VtsStatsCharts from '@core/components/stats-charts/VtsStatsCharts.vue'
import VtsStatsPeriodDropdown from '@core/components/stats-period-dropdown/VtsStatsPeriodDropdown.vue'
import { useHostStatsCharts } from '@core/composables/stats-charts/host-stats-charts.composable.ts'
import { HOST_POWER_STATE } from '@vates/types'
import type { XapiStatsGranularity } from '@vates/types/common'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'

const { host } = defineProps<{
  host: FrontXoHost
}>()

const { t } = useI18n()

const granularity = ref<XapiStatsGranularity>('seconds')

const views = ref<StatsChartViews>({})

const isHostRunning = computed(() => host.power_state === HOST_POWER_STATE.RUNNING)

// Halted hosts have no stats to fetch
const { data, error } = useFetchStats('host', () => (isHostRunning.value ? host.id : undefined), granularity)

const charts = useHostStatsCharts(() => data.value ?? undefined, views)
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
