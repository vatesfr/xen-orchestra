<template>
  <VtsStatsLayout v-model:granularity="granularity">
    <template v-if="!isVmActive" #hero>
      <VtsObjectOffHero type="vm" />
    </template>
    <VtsStatsCharts v-model:views="views" :charts :granularity :loading="data === null" :error="!!error" />
  </VtsStatsLayout>
</template>

<script lang="ts" setup>
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { useFetchStats } from '@/shared/composables/fetch-stats.composable.ts'
import { GRANULARITY } from '@/shared/utils/rest-api-stats.ts'
import type { StatsChartViews } from '@core/types/stats-chart.ts'
import VtsObjectOffHero from '@core/components/object-off-hero/VtsObjectOffHero.vue'
import VtsStatsCharts from '@core/components/stats-charts/VtsStatsCharts.vue'
import VtsStatsLayout from '@core/components/stats-layout/VtsStatsLayout.vue'
import { useVmStatsCharts } from '@core/composables/stats-charts/vm-stats-charts.composable.ts'
import { VM_POWER_STATE } from '@vates/types'
import type { XapiStatsGranularity } from '@vates/types/common'
import { computed, ref } from 'vue'

const { vm } = defineProps<{
  vm: FrontXoVm
}>()

const granularity = ref<XapiStatsGranularity>(GRANULARITY.Seconds)

const views = ref<StatsChartViews>({})

const isVmActive = computed(() => vm.power_state === VM_POWER_STATE.RUNNING || vm.power_state === VM_POWER_STATE.PAUSED)

const { data, error } = useFetchStats('vm', () => (isVmActive.value ? vm.id : undefined), granularity)

const charts = useVmStatsCharts(() => data.value ?? undefined, views)
</script>
