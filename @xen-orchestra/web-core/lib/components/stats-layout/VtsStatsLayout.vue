<template>
  <div class="vts-stats-layout">
    <slot v-if="slots.hero" name="hero" />
    <template v-else>
      <div class="period">
        <VtsDropdownSelect v-model="granularity" :options variant="primary" size="medium" />
      </div>
      <slot />
    </template>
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

const slots = defineSlots<{
  default(): any
  // Replaces the period selector and the charts, e.g. when the object is off
  hero?(): any
}>()

const getGranularityLabel = useStatsGranularityLabel()

const options = computed(() =>
  STATS_GRANULARITIES.map(granularity => ({ value: granularity, label: getGranularityLabel(granularity) }))
)
</script>

<style lang="postcss" scoped>
.vts-stats-layout {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 0.8rem;
  min-height: 0;
  padding: 0.8rem;
  overflow-y: auto;

  .period {
    display: flex;
    justify-content: flex-end;
  }
}
</style>
