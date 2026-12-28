<template>
  <UiTitle>
    {{ t('dir:usage') }}
    <template #action>
      <UiButton accent="brand" left-icon="fa:download" size="medium" variant="secondary" @click="exportCsv()"
        >CSV</UiButton
      >
    </template>
  </UiTitle>
  <p class="typo-body-regular muted">
    {{ monthLabel(month) }} · {{ portal.currentGroup?.path }} · {{ t('dir:not-invoiced') }}
  </p>

  <UiCard>
    <div class="summary">
      <div class="figures">
        <VtsKeyFigure
          :label="t('dir:month-to-date')"
          :value="formatMoney(portal.monthToDate, portal.currency)"
          accent="neutral"
          size="large"
        />
        <VtsKeyFigure
          :label="t('dir:projected', { month: monthLabel(month) })"
          :value="formatMoney(projectMonth(portal.monthToDate, month), portal.currency)"
          accent="neutral"
          size="medium"
        >
          <template #footnote>{{ t('dir:projected-hint') }}</template>
        </VtsKeyFigure>
      </div>
      <CostChart />
    </div>
  </UiCard>

  <UiCard>
    <UiCardTitle>{{ t('dir:by-instance') }}</UiCardTitle>
    <VtsTable :state="rows.length === 0 ? { type: 'no-data', size: 'small' } : undefined">
      <thead>
        <tr>
          <VtsHeaderCell>{{ t('dir:instances') }}</VtsHeaderCell>
          <VtsHeaderCell>{{ t('dir:running-hours') }}</VtsHeaderCell>
          <VtsHeaderCell>{{ t('dir:compute') }}</VtsHeaderCell>
          <VtsHeaderCell>{{ t('dir:storage') }}</VtsHeaderCell>
          <VtsHeaderCell>{{ t('dir:total') }}</VtsHeaderCell>
        </tr>
      </thead>
      <tbody>
        <VtsRow v-for="row in rows" :key="row.vm_uuid">
          <VtsTextCell>{{ row.vm_name }}</VtsTextCell>
          <VtsNumberCell>{{ formatNumber(row.running_hours) }}</VtsNumberCell>
          <VtsNumberCell>{{ formatMoney(row.computeCost, portal.currency) }}</VtsNumberCell>
          <VtsNumberCell>{{ formatMoney(row.storageCost, portal.currency) }}</VtsNumberCell>
          <VtsNumberCell>{{ formatMoney(row.cost, portal.currency) }}</VtsNumberCell>
        </VtsRow>
      </tbody>
    </VtsTable>
    <p class="typo-body-regular-small muted">{{ t('dir:usage-rules') }}</p>
  </UiCard>
</template>

<script lang="ts" setup>
import CostChart from '@/components/CostChart.vue'
import { currentMonth, formatMoney, formatNumber, monthLabel, projectMonth } from '@/shared/format.ts'
import { usePortalStore } from '@/stores/portal.store.ts'
import VtsKeyFigure from '@core/components/key-figure/VtsKeyFigure.vue'
import VtsHeaderCell from '@core/components/table/cells/VtsHeaderCell.vue'
import VtsNumberCell from '@core/components/table/cells/VtsNumberCell.vue'
import VtsTextCell from '@core/components/table/cells/VtsTextCell.vue'
import VtsRow from '@core/components/table/VtsRow.vue'
import VtsTable from '@core/components/table/VtsTable.vue'
import UiButton from '@core/components/ui/button/UiButton.vue'
import UiCard from '@core/components/ui/card/UiCard.vue'
import UiCardTitle from '@core/components/ui/card-title/UiCardTitle.vue'
import UiTitle from '@core/components/ui/title/UiTitle.vue'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { t } = useI18n()
const portal = usePortalStore()
const month = currentMonth()

const rows = computed(() => {
  const rates = portal.catalog?.pricing.rates
  return (portal.usage?.instances ?? []).map(row => {
    const computeCost =
      rates === undefined ? 0 : row.vcpu_hours * rates.vcpuHour + row.memory_gib_hours * rates.memoryGibHour
    return { ...row, computeCost, storageCost: Math.max(0, row.cost - computeCost) }
  })
})

function exportCsv() {
  const lines = [
    'instance,running_hours,vcpu_hours,memory_gib_hours,storage_gib_hours,cost',
    ...rows.value.map(row =>
      [
        row.vm_name,
        row.running_hours,
        row.vcpu_hours,
        row.memory_gib_hours,
        Object.values(row.storage_gib_hours).reduce((a, b) => a + b, 0),
        row.cost,
      ].join(',')
    ),
  ]
  const url = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv' }))
  const link = document.createElement('a')
  link.href = url
  link.download = `${portal.currentGroup?.path.replace('/', '-')}-${month}.csv`
  link.click()
  URL.revokeObjectURL(url)
}
</script>

<style lang="postcss" scoped>
.muted {
  color: var(--color-neutral-txt-secondary);
}

p.muted:first-of-type {
  margin: -1.6rem 0 0;
}

.summary {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 2fr);
  gap: 3.2rem;
  align-items: start;

  @media (--small-or-medium) {
    grid-template-columns: minmax(0, 1fr);
  }
}

.figures {
  display: flex;
  flex-direction: column;
  gap: 2.4rem;
}
</style>
