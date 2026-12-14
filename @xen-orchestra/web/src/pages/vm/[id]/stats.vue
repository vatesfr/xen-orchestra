<template>
  <VtsStatsLayout v-model:granularity="granularity">
    <template v-if="!isRunning" #hero>
      <VtsObjectOffHero :type="offHeroType" />
    </template>
    <VtsStatsCharts v-model:views="views" :charts :granularity :loading="data === null" :error="!!error" />
  </VtsStatsLayout>
</template>

<script lang="ts" setup>
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { isVmRunning } from '@/modules/vm/utils/xo-vm.util.ts'
import { useFetchStats } from '@/shared/composables/fetch-stats.composable.ts'
import VtsObjectOffHero from '@core/components/object-off-hero/VtsObjectOffHero.vue'
import VtsStatsCharts from '@core/components/stats-charts/VtsStatsCharts.vue'
import VtsStatsLayout from '@core/components/stats-layout/VtsStatsLayout.vue'
import { useStatsSettings } from '@core/composables/stats-charts/stats-settings.composable.ts'
import { useVmStatsCharts } from '@core/composables/stats-charts/vm-stats-charts.composable.ts'
import { VM_POWER_STATE } from '@vates/types'
import { computed } from 'vue'

const { vm } = defineProps<{
  vm: FrontXoVm
}>()

const { granularity, views } = useStatsSettings()

const isRunning = computed(() => isVmRunning(vm))

const offHeroType = computed(() => (vm.power_state === VM_POWER_STATE.PAUSED ? 'paused-vm' : 'vm'))

const { data, error } = useFetchStats('vm', () => (isRunning.value ? vm.id : undefined), granularity)

const charts = useVmStatsCharts(data, views)
</script>
