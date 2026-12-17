<template>
  <UiTitle>
    {{ t('dir:good-morning', { name: firstName }) }}
    <template #action>
      <UiButton
        accent="brand"
        left-icon="fa:plus"
        size="medium"
        variant="primary"
        @click="router.push('/instances/new')"
      >
        {{ t('dir:new-instance') }}
      </UiButton>
    </template>
  </UiTitle>
  <p class="typo-body-regular subtitle">
    <strong>{{ tenant.currentProject.name }}</strong> · {{ tenant.currentProject.description }}
  </p>

  <UiAlert v-if="tenant.unprotectedInstances.length > 0" accent="warning">
    {{ t('dir:not-backed-up', { n: tenant.unprotectedInstances.length }) }}
    <template #description>{{ t('dir:not-backed-up-description') }}</template>
  </UiAlert>

  <div class="tiles">
    <UiCard>
      <UiCardTitle>{{ t('dir:instances') }}</UiCardTitle>
      <VtsKeyFigure
        :label="t('dir:running')"
        :value="tenant.runningInstances.length"
        :reference="tenant.projectInstances.length"
        accent="neutral"
        size="large"
      >
        <template #footnote>
          {{ t('dir:allocated', { vcpus: tenant.quotaUsage.vcpus, memory: tenant.quotaUsage.memoryGiB }) }}
        </template>
      </VtsKeyFigure>
    </UiCard>
    <UiCard>
      <UiCardTitle>{{ t('dir:internal-cost') }}</UiCardTitle>
      <VtsKeyFigure
        :label="t('dir:month-to-date')"
        :value="formatMoney(tenant.monthToDate.total, tenant.currency)"
        accent="neutral"
        size="large"
      >
        <template #footnote>
          {{ t('dir:projected', { month: monthLabel() }) }}:
          {{ formatMoney(tenant.monthToDate.projected, tenant.currency) }}
        </template>
      </VtsKeyFigure>
    </UiCard>
    <UiCard>
      <UiCardTitle>{{ t('dir:storage') }}</UiCardTitle>
      <VtsKeyFigure
        :label="t('dir:quota-storage')"
        :value="Math.round(tenant.quotaUsage.storageGiB)"
        :reference="tenant.currentProject.quota.storageGiB"
        unit="GiB"
        accent="neutral"
        size="large"
      >
        <template #footnote>{{ t('dir:snapshots-kept', tenant.quotaUsage.snapshots) }}</template>
      </VtsKeyFigure>
    </UiCard>
    <UiCard>
      <UiCardTitle>{{ t('dir:backups') }}</UiCardTitle>
      <VtsKeyFigure
        :label="t('dir:protected')"
        :value="tenant.protectedInstances.length"
        :reference="tenant.projectInstances.length"
        :accent="tenant.unprotectedInstances.length > 0 ? 'warning' : 'neutral'"
        size="large"
      >
        <template #footnote>{{
          lastBackup ? t('dir:last-restore-point', { when: formatRelative(lastBackup) }) : '-'
        }}</template>
      </VtsKeyFigure>
    </UiCard>
  </div>

  <div class="columns">
    <div class="main-column">
      <UiCard>
        <UiCardTitle>
          {{ t('dir:internal-cost') }}
          <template #description>
            {{
              t('dir:internal-cost-summary', {
                spent: formatMoney(tenant.monthToDate.total, tenant.currency),
                rate: formatRate(tenant.monthToDate.hourlyRate, tenant.currency),
              })
            }}
          </template>
        </UiCardTitle>
        <CostChart />
      </UiCard>

      <UiCard>
        <div class="card-header">
          <UiCardTitle>
            {{ t('dir:instances') }}
            <template #info
              ><UiCounter :value="tenant.projectInstances.length" accent="neutral" size="small" variant="secondary"
            /></template>
          </UiCardTitle>
          <UiLink size="small" to="/instances">{{ t('dir:view-all') }}</UiLink>
        </div>
        <InstanceTable :instances="tenant.projectInstances" compact />
      </UiCard>
    </div>

    <div class="side-column">
      <UiCard>
        <UiCardTitle>
          {{ t('dir:quotas') }}
          <template #description>{{ t('dir:quotas-set-by', { provider: tenant.branding.name }) }}</template>
        </UiCardTitle>
        <QuotaBars :quota="tenant.currentProject.quota" :usage="tenant.quotaUsage" />
        <UiLink :href="tenant.branding.supportUrl" size="small">{{
          t('dir:need-more', { provider: tenant.branding.name })
        }}</UiLink>
      </UiCard>

      <UiCard>
        <UiCardTitle>{{ t('dir:activity') }}</UiCardTitle>
        <ActivityList :entries="tenant.projectActivity.slice(0, 6)" />
      </UiCard>
    </div>
  </div>
</template>

<script lang="ts" setup>
import ActivityList from '@/components/ActivityList.vue'
import CostChart from '@/components/CostChart.vue'
import InstanceTable from '@/components/InstanceTable.vue'
import QuotaBars from '@/components/QuotaBars.vue'
import { formatMoney, formatRate, formatRelative, monthLabel } from '@/shared/format.ts'
import { useTenantStore } from '@/stores/tenant.store.ts'
import VtsKeyFigure from '@core/components/key-figure/VtsKeyFigure.vue'
import UiAlert from '@core/components/ui/alert/UiAlert.vue'
import UiButton from '@core/components/ui/button/UiButton.vue'
import UiCard from '@core/components/ui/card/UiCard.vue'
import UiCardTitle from '@core/components/ui/card-title/UiCardTitle.vue'
import UiCounter from '@core/components/ui/counter/UiCounter.vue'
import UiLink from '@core/components/ui/link/UiLink.vue'
import UiTitle from '@core/components/ui/title/UiTitle.vue'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'

const { t } = useI18n()
const router = useRouter()
const tenant = useTenantStore()

const firstName = computed(() => tenant.currentUser.name.split(' ')[0])

const lastBackup = computed(() =>
  tenant.projectInstances
    .map(i => i.lastBackupAt)
    .filter((d): d is string => d !== undefined)
    .sort()
    .at(-1)
)
</script>

<style lang="postcss" scoped>
.subtitle {
  margin: -1.6rem 0 0;
  color: var(--color-neutral-txt-secondary);
}

.tiles {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 1.6rem;

  @media (--small-or-medium) {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

.muted {
  color: var(--color-neutral-txt-secondary);
}

.columns {
  display: grid;
  grid-template-columns: minmax(0, 2fr) minmax(0, 1fr);
  gap: 1.6rem;
  align-items: start;

  @media (--small-or-medium) {
    grid-template-columns: minmax(0, 1fr);
  }
}

.main-column,
.side-column {
  display: flex;
  flex-direction: column;
  gap: 1.6rem;
}

.card-header {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
}
</style>
