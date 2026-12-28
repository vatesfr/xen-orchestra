<template>
  <UiTitle>
    {{ t('dir:dashboard') }}
    <template #action>
      <UiButton
        accent="brand"
        left-icon="fa:plus"
        size="medium"
        variant="primary"
        @click="router.push('/instances/new')"
      >
        {{ t('dir:create-instance') }}
      </UiButton>
    </template>
  </UiTitle>
  <UiInfo accent="info" wrap>{{ t('dir:not-invoiced') }}</UiInfo>

  <div class="tiles">
    <UiCard>
      <VtsKeyFigure :label="t('dir:instances')" :value="portal.instances.length" accent="neutral" size="large">
        <template #footnote>{{ portal.running.length }} {{ t('dir:running') }}</template>
      </VtsKeyFigure>
    </UiCard>
    <UiCard>
      <VtsKeyFigure :label="t('dir:processors')" :value="portal.allocated.vcpus" accent="neutral" size="large">
        <template #footnote>{{ t('dir:allocated') }}</template>
      </VtsKeyFigure>
    </UiCard>
    <UiCard>
      <VtsKeyFigure
        :label="t('dir:allocated-memory')"
        :value="formatNumber(portal.allocated.memoryBytes / GIB)"
        unit="Gio"
        accent="neutral"
        size="large"
      />
    </UiCard>
    <UiCard>
      <VtsKeyFigure
        :label="t('dir:cost-month')"
        :value="formatMoney(portal.monthToDate, portal.currency)"
        accent="neutral"
        size="large"
      >
        <template #footnote>
          {{ t('dir:projected', { month: monthLabel(month) }) }} :
          {{ formatMoney(projectMonth(portal.monthToDate, month), portal.currency) }}
        </template>
      </VtsKeyFigure>
    </UiCard>
  </div>

  <div class="columns">
    <UiCard>
      <div class="card-header">
        <UiCardTitle>{{ t('dir:cost-chart') }}</UiCardTitle>
        <UiLink size="small" to="/usage">{{ t('dir:usage') }}</UiLink>
      </div>
      <CostChart />
    </UiCard>
    <UiCard>
      <div class="card-header">
        <UiCardTitle>{{ t('dir:instances') }}</UiCardTitle>
        <UiLink size="small" to="/instances">{{ t('dir:instances') }}</UiLink>
      </div>
      <InstanceTable :instances="portal.instances" compact />
    </UiCard>
  </div>
</template>

<script lang="ts" setup>
import CostChart from '@/components/CostChart.vue'
import InstanceTable from '@/components/InstanceTable.vue'
import { currentMonth, formatMoney, formatNumber, monthLabel, projectMonth } from '@/shared/format.ts'
import { usePortalStore } from '@/stores/portal.store.ts'
import VtsKeyFigure from '@core/components/key-figure/VtsKeyFigure.vue'
import UiButton from '@core/components/ui/button/UiButton.vue'
import UiCard from '@core/components/ui/card/UiCard.vue'
import UiCardTitle from '@core/components/ui/card-title/UiCardTitle.vue'
import UiInfo from '@core/components/ui/info/UiInfo.vue'
import UiLink from '@core/components/ui/link/UiLink.vue'
import UiTitle from '@core/components/ui/title/UiTitle.vue'
import { useI18n } from 'vue-i18n'
import { onMounted } from 'vue'
import { useRouter } from 'vue-router'

const GIB = 1024 ** 3
const { t } = useI18n()
const router = useRouter()
const portal = usePortalStore()
const month = currentMonth()

// a provider administrator without project lands on the catalog
onMounted(() => {
  if (portal.projects.length === 0 && portal.me?.isProviderAdmin) {
    router.replace('/admin/images')
  }
})
</script>

<style lang="postcss" scoped>
.tiles {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 1.6rem;

  @media (--small-or-medium) {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

.columns {
  display: grid;
  grid-template-columns: minmax(0, 3fr) minmax(0, 2fr);
  gap: 1.6rem;
  align-items: start;

  @media (--small-or-medium) {
    grid-template-columns: minmax(0, 1fr);
  }
}

.card-header {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
}
</style>
