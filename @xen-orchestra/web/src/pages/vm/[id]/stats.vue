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
      <VtsStatsToolbar v-model:granularity="granularity" v-model:show-totals="showTotals" />
      <VtsStatsCharts :charts :granularity :loading="data === null" :error="!!error" />
    </template>
  </div>
</template>

<script lang="ts" setup>
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { useFetchStats } from '@/shared/composables/fetch-stats.composable.ts'
import VtsStateHero from '@core/components/state-hero/VtsStateHero.vue'
import VtsStatsCharts from '@core/components/stats-charts/VtsStatsCharts.vue'
import VtsStatsToolbar from '@core/components/stats-toolbar/VtsStatsToolbar.vue'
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

const showTotals = ref(false)

// A paused VM is still on its host, which keeps recording its stats
const isVmActive = computed(() => vm.power_state === VM_POWER_STATE.RUNNING || vm.power_state === VM_POWER_STATE.PAUSED)

// Halted and suspended VMs have no stats to fetch
const { data, error } = useFetchStats('vm', () => (isVmActive.value ? vm.id : undefined), granularity)

const charts = useVmStatsCharts(() => data.value ?? undefined, showTotals)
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
