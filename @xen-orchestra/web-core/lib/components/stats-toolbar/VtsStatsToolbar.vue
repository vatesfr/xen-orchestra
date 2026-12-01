<template>
  <UiCard horizontal class="vts-stats-toolbar">
    <UiToggle v-model="showTotals">{{ t('show-totals') }}</UiToggle>
    <VtsSelect :id accent="neutral" class="granularity" />
  </UiCard>
</template>

<script lang="ts" setup>
import VtsSelect from '@core/components/select/VtsSelect.vue'
import UiCard from '@core/components/ui/card/UiCard.vue'
import UiToggle from '@core/components/ui/toggle/UiToggle.vue'
import {
  STATS_GRANULARITIES,
  useStatsGranularityLabel,
} from '@core/composables/stats-charts/stats-granularity.composable.ts'
import { useFormSelect } from '@core/packages/form-select'
import type { XapiStatsGranularity } from '@vates/types/common'
import { useI18n } from 'vue-i18n'

const granularity = defineModel<XapiStatsGranularity>('granularity', { required: true })

const showTotals = defineModel<boolean>('showTotals', { required: true })

const { t } = useI18n()

const getGranularityLabel = useStatsGranularityLabel()

const { id } = useFormSelect(STATS_GRANULARITIES, {
  model: granularity,
  required: true,
  option: {
    label: getGranularityLabel,
  },
})
</script>

<style lang="postcss" scoped>
.vts-stats-toolbar {
  flex-wrap: wrap;
  gap: 1.6rem;
  align-items: center;
  justify-content: space-between;

  .granularity {
    min-width: 20rem;
  }
}
</style>
