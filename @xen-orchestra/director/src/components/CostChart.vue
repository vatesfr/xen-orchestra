<template>
  <div class="cost-chart">
    <VtsLinearChart :data :max-value="maxValue" :value-formatter="formatValue" distinct-series time-format="%d/%m" />
  </div>
</template>

<script lang="ts" setup>
import { formatMoney, projectMonth } from '@/shared/format.ts'
import { usePortalStore } from '@/stores/portal.store.ts'
import VtsLinearChart from '@core/components/linear-chart/VtsLinearChart.vue'
import type { LinearChartData } from '@core/types/chart.ts'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { t } = useI18n()
const portal = usePortalStore()

const spent = computed(() => {
  let total = 0
  return (portal.usage?.daily ?? []).map(({ day, cost }) => {
    total += cost
    return { timestamp: new Date(day).getTime() + 86_400_000, value: Number(total.toFixed(2)) }
  })
})

const projection = computed(() => {
  const month = portal.usage?.month
  const last = spent.value.at(-1)
  if (month === undefined || last === undefined) {
    return []
  }
  const end = new Date(`${month}-01T00:00:00Z`)
  end.setUTCMonth(end.getUTCMonth() + 1)
  return [last, { timestamp: end.getTime(), value: Number(projectMonth(portal.monthToDate, month).toFixed(2)) }]
})

const data = computed<LinearChartData>(() => [
  { label: t('dir:spent'), data: spent.value, lineType: 'solid', colorIndex: 2 },
  { label: t('dir:projection'), data: projection.value, lineType: 'dashed', colorIndex: 2 },
])

const maxValue = computed(() => {
  const top = Math.max(1, ...projection.value.map(point => point.value), ...spent.value.map(point => point.value))
  const magnitude = 10 ** Math.floor(Math.log10(top))
  return Math.ceil((top * 1.15) / magnitude) * magnitude
})

const formatValue = (value: number | null) => (value === null ? '' : formatMoney(value, portal.currency))
</script>

<style lang="postcss" scoped>
.cost-chart {
  height: 28rem;
}
</style>
