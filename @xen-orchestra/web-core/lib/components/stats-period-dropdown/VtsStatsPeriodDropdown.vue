<template>
  <div class="vts-stats-period-dropdown">
    <VtsDropdownSelect v-model="granularity" :options variant="primary" size="medium" />
  </div>
</template>

<script lang="ts" setup>
import VtsDropdownSelect from '@core/components/dropdown-select/VtsDropdownSelect.vue'
import {
  STATS_GRANULARITIES,
  useStatsGranularityLabel,
} from '@core/composables/stats-charts/stats-granularity.composable.ts'
import type { XapiStatsGranularity } from '@vates/types/common'
import { computed } from 'vue'

const granularity = defineModel<XapiStatsGranularity>('granularity', { required: true })

const getGranularityLabel = useStatsGranularityLabel()

const options = computed(() =>
  STATS_GRANULARITIES.map(granularity => ({ value: granularity, label: getGranularityLabel(granularity) }))
)
</script>

<style lang="postcss" scoped>
.vts-stats-period-dropdown {
  display: flex;
  justify-content: flex-end;
}
</style>
