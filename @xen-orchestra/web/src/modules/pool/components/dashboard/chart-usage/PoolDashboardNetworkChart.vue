<template>
  <UiCard :has-error="error">
    <UiCardTitle>
      {{ t('network-throughput') }}
      <template #description>{{ t('last-week') }}</template>
    </UiCardTitle>
    <VtsStateHero v-if="loading || data === null" format="card" type="busy" size="medium" />
    <VtsStateHero v-else-if="error" format="card" type="error" size="medium">
      {{ t('error-no-data') }}
    </VtsStateHero>
    <VtsStateHero v-else-if="networkUsage.length === 0" format="card" type="no-data" size="medium">
      {{ t('no-data-to-calculate') }}
    </VtsStateHero>
    <VtsLinearChart v-else :data="networkUsage" :max-value :value-formatter="formatChartBytes" />
  </UiCard>
</template>

<script lang="ts" setup>
import { buildStackedNetworkUsageSeries } from '@/modules/pool/utils/xo-pool-dashboard.util.ts'
import { getPairedUsageMaxValue } from '@/shared/utils/chart-stats.util.ts'
import type { LinearChartData } from '@core/types/chart.ts'
import VtsStateHero from '@core/components/state-hero/VtsStateHero.vue'
import UiCard from '@core/components/ui/card/UiCard.vue'
import UiCardTitle from '@core/components/ui/card-title/UiCardTitle.vue'
import { formatChartBytes } from '@core/utils/size.util.ts'
import type { XapiPoolStats } from '@vates/types/common'
import { computed, defineAsyncComponent } from 'vue'
import { useI18n } from 'vue-i18n'

const { data, loading } = defineProps<{
  data: XapiPoolStats | null
  loading: boolean
  error?: boolean
}>()

const VtsLinearChart = defineAsyncComponent(() => import('@core/components/linear-chart/VtsLinearChart.vue'))

const { t } = useI18n()

const networkUsageSeries = computed(() => buildStackedNetworkUsageSeries(data))

const networkUsage = computed<LinearChartData>(() => {
  const [download, upload] = networkUsageSeries.value

  if (download.length === 0 && upload.length === 0) {
    return []
  }

  return [
    {
      label: t('network-upload'),
      data: upload,
    },
    {
      label: t('network-download'),
      data: download,
    },
  ]
})

const maxValue = computed(() => getPairedUsageMaxValue(networkUsageSeries.value, { step: 50 }))
</script>
