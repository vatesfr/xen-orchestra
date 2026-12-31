<template>
  <div class="vts-stats-layout">
    <slot v-if="slots.hero" name="hero" />
    <template v-else>
      <div class="period">
        <VtsDropdownSelect :id variant="primary" size="medium" />
      </div>
      <slot />
    </template>
  </div>
</template>

<script lang="ts" setup>
import VtsDropdownSelect from '@core/components/select/VtsDropdownSelect.vue'
import { useStatsGranularityLabel } from '@core/composables/stats-charts/stats-granularity-label.composable.ts'
import { useFormSelect } from '@core/packages/form-select'
import { STATS_GRANULARITIES } from '@core/utils/stats-chart.util.ts'
import type { XapiStatsGranularity } from '@vates/types/common'

const granularity = defineModel<XapiStatsGranularity>('granularity', { required: true })

const slots = defineSlots<{
  default(): any
  hero?(): any
}>()

const { getGranularityLabel } = useStatsGranularityLabel()

const { id } = useFormSelect(STATS_GRANULARITIES, {
  model: granularity,
  option: { label: option => getGranularityLabel(option) },
})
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
