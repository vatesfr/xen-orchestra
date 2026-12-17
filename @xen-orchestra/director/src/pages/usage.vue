<template>
  <UiTitle>
    {{ t('dir:usage-costs-title') }}
    <template #action>
      <UiButton accent="brand" left-icon="fa:download" size="medium" variant="secondary" @click="exportCsv()">
        {{ t('dir:export-csv') }}
      </UiButton>
    </template>
  </UiTitle>
  <p class="typo-body-regular subtitle">
    {{ monthLabel() }} · {{ t('dir:not-invoiced') }}
    <template v-if="tenant.organization.costCenter">
      · {{ t('dir:cost-center', { name: tenant.organization.costCenter }) }}</template
    >
  </p>

  <UiCard>
    <div class="summary">
      <div class="figures">
        <VtsKeyFigure
          :label="t('dir:month-to-date')"
          :value="formatMoney(cost.total, tenant.currency)"
          accent="neutral"
          size="large"
        >
          <template #footnote>{{ t('dir:n-of-days', { n: elapsedDays, total: daysInMonth }) }}</template>
        </VtsKeyFigure>
        <VtsKeyFigure
          :label="t('dir:projected', { month: monthLabel() })"
          :value="formatMoney(cost.projected, tenant.currency)"
          accent="neutral"
          size="medium"
        >
          <template #footnote>{{
            t('dir:current-rate', { rate: formatRate(cost.hourlyRate, tenant.currency) })
          }}</template>
        </VtsKeyFigure>
        <VtsStackedBarWithLegend :segments="segments" :max-value="{ value: cost.total }" />
      </div>
      <CostChart class="chart" />
    </div>
  </UiCard>

  <UiCard>
    <UiCardTitle>
      {{ t('dir:by-instance') }}
      <template #description>{{ t('dir:by-instance-description') }}</template>
    </UiCardTitle>
    <VtsTable>
      <thead>
        <tr>
          <VtsHeaderCell>{{ t('dir:instances') }}</VtsHeaderCell>
          <VtsHeaderCell>{{ t('dir:tier') }}</VtsHeaderCell>
          <VtsHeaderCell>{{ t('dir:compute') }}</VtsHeaderCell>
          <VtsHeaderCell>{{ t('dir:storage') }}</VtsHeaderCell>
          <VtsHeaderCell>{{ t('dir:snapshots') }}</VtsHeaderCell>
          <VtsHeaderCell>{{ t('dir:total') }}</VtsHeaderCell>
        </tr>
      </thead>
      <tbody>
        <VtsRow v-for="row in tenant.projectCosts" :key="row.instance.id">
          <VtsTextCell>
            {{ row.instance.name }}
            <span class="typo-body-regular-small muted">
              · {{ t('dir:hours-running', { n: row.instance.runningHoursThisMonth }) }}</span
            >
          </VtsTextCell>
          <VtsTagCell :tag="tenant.vmClassById(row.instance.vmClassId).name" accent="info" />
          <VtsNumberCell>{{ formatMoney(row.compute, tenant.currency) }}</VtsNumberCell>
          <VtsNumberCell>{{ formatMoney(row.storage, tenant.currency) }}</VtsNumberCell>
          <VtsNumberCell>{{ formatMoney(row.snapshots, tenant.currency) }}</VtsNumberCell>
          <VtsNumberCell
            ><strong>{{ formatMoney(row.total, tenant.currency) }}</strong></VtsNumberCell
          >
        </VtsRow>
        <VtsRow>
          <VtsTextCell
            ><strong>{{ t('dir:total') }}</strong></VtsTextCell
          >
          <VtsTextCell />
          <VtsNumberCell>{{ formatMoney(cost.compute, tenant.currency) }}</VtsNumberCell>
          <VtsNumberCell>{{ formatMoney(cost.storage, tenant.currency) }}</VtsNumberCell>
          <VtsNumberCell>{{ formatMoney(cost.snapshots, tenant.currency) }}</VtsNumberCell>
          <VtsNumberCell
            ><strong>{{ formatMoney(cost.total, tenant.currency) }}</strong></VtsNumberCell
          >
        </VtsRow>
      </tbody>
    </VtsTable>
    <p class="typo-body-regular-small muted footnote">
      {{ t('dir:usage-footnote', { provider: tenant.branding.name }) }}
    </p>
  </UiCard>
</template>

<script lang="ts" setup>
import CostChart from '@/components/CostChart.vue'
import { endOfMonth, formatMoney, formatRate, monthLabel, startOfMonth } from '@/shared/format.ts'
import { NOW } from '@/stores/fixtures.ts'
import { useTenantStore } from '@/stores/tenant.store.ts'
import VtsKeyFigure from '@core/components/key-figure/VtsKeyFigure.vue'
import VtsStackedBarWithLegend from '@core/components/stacked-bar-with-legend/VtsStackedBarWithLegend.vue'
import VtsHeaderCell from '@core/components/table/cells/VtsHeaderCell.vue'
import VtsNumberCell from '@core/components/table/cells/VtsNumberCell.vue'
import VtsTagCell from '@core/components/table/cells/VtsTagCell.vue'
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
const tenant = useTenantStore()

const cost = computed(() => tenant.monthToDate)

const elapsedDays = NOW.getUTCDate()
const daysInMonth = Math.round((endOfMonth(NOW).getTime() - startOfMonth(NOW).getTime()) / 86_400_000)

const segments = computed(() => [
  { label: t('dir:compute'), value: Number(cost.value.compute.toFixed(2)), accent: 'info' as const },
  { label: t('dir:storage'), value: Number(cost.value.storage.toFixed(2)), accent: 'success' as const },
  { label: t('dir:snapshots'), value: Number(cost.value.snapshots.toFixed(2)), accent: 'warning' as const },
])

function exportCsv() {
  const lines = [
    ['instance', 'tier', 'running_hours', 'compute', 'storage', 'snapshots', 'total'].join(','),
    ...tenant.projectCosts.map(row =>
      [
        row.instance.name,
        tenant.vmClassById(row.instance.vmClassId).name,
        row.instance.runningHoursThisMonth,
        row.compute.toFixed(4),
        row.storage.toFixed(4),
        row.snapshots.toFixed(4),
        row.total.toFixed(4),
      ].join(',')
    ),
  ]
  const url = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv' }))
  const link = document.createElement('a')
  link.href = url
  link.download = `${tenant.currentProject.name.toLowerCase()}-usage-${NOW.toISOString().slice(0, 7)}.csv`
  link.click()
  URL.revokeObjectURL(url)
}
</script>

<style lang="postcss" scoped>
.subtitle {
  margin: -1.6rem 0 0;
  color: var(--color-neutral-txt-secondary);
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

.muted {
  color: var(--color-neutral-txt-secondary);
}

.footnote {
  margin: 1.6rem 0 0;
}
</style>
