<template>
  <div class="cost-chart">
    <VtsLinearChart :data distinct-series :max-value="maxValue" :value-formatter="formatValue" time-format="%b %d" />
  </div>
</template>

<script lang="ts" setup>
import { formatMoney } from '@/shared/format.ts'
import { useTenantStore } from '@/stores/tenant.store.ts'
import VtsLinearChart from '@core/components/linear-chart/VtsLinearChart.vue'
import type { LinearChartData } from '@core/types/chart.ts'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { t } = useI18n()
const tenant = useTenantStore()

// Two series: what was spent (solid) and the projection at the current rate (dashed). `lineType` is a
// VtsLinearChart prop, so no chart code is needed here.
const data = computed<LinearChartData>(() => [
  { label: t('dir:spent'), data: tenant.costSeries.spent, lineType: 'solid', colorIndex: 2 },
  { label: t('dir:projection'), data: tenant.costSeries.projection, lineType: 'dashed', colorIndex: 2 },
])

const maxValue = computed(() => Math.ceil((tenant.monthToDate.projected * 1.15) / 5) * 5)

const formatValue = (value: number | null) => (value === null ? '' : formatMoney(value, tenant.currency))
</script>

<style lang="postcss" scoped>
.cost-chart {
  height: 30rem;
  padding-bottom: 1.6rem;
}
</style>
