<template>
  <VtsStatsLayout v-model:granularity="granularity">
    <template v-if="!canShowStats" #hero>
      <VtsObjectOffHero v-if="!isVmRunning" :type="offHeroType" />
      <VtsStateHero v-else format="page" type="busy" size="large" />
    </template>
    <VtsStatsCharts
      v-model:views="views"
      :charts
      :granularity
      :loading="vmStats === undefined"
      :error="hasError || !!lastError"
    />
  </VtsStatsLayout>
</template>

<script lang="ts" setup>
import { useObjectStats } from '@/composables/object-stats.composable.ts'
import { VM_POWER_STATE } from '@/libs/xen-api/xen-api.enums.ts'
import type { XenApiVm } from '@/libs/xen-api/xen-api.types.ts'
import { usePageTitleStore } from '@/stores/page-title.store.ts'
import { useHostStore } from '@/stores/xen-api/host.store.ts'
import { useVmStore } from '@/stores/xen-api/vm.store.ts'
import VtsObjectOffHero from '@core/components/object-off-hero/VtsObjectOffHero.vue'
import VtsStateHero from '@core/components/state-hero/VtsStateHero.vue'
import VtsStatsCharts from '@core/components/stats-charts/VtsStatsCharts.vue'
import VtsStatsLayout from '@core/components/stats-layout/VtsStatsLayout.vue'
import { useStatsSettings } from '@core/composables/stats-charts/stats-settings.composable.ts'
import { useVmStatsCharts } from '@core/composables/stats-charts/vm-stats-charts.composable.ts'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'

const { t } = useI18n()

usePageTitleStore().setTitle(t('stats'))

const route = useRoute<'/vm/[uuid]/stats'>()

const { getByUuid, getStats, lastError } = useVmStore().subscribe()

const { isReady: areHostsReady } = useHostStore().subscribe()

const vm = computed(() => getByUuid(route.params.uuid as XenApiVm['uuid']))

const isVmRunning = computed(() => vm.value?.power_state === VM_POWER_STATE.RUNNING)

const offHeroType = computed(() => (vm.value?.power_state === VM_POWER_STATE.PAUSED ? 'paused-vm' : 'vm'))

const canShowStats = computed(() => isVmRunning.value && areHostsReady.value)

const { granularity, views } = useStatsSettings()

const { response: vmStats, hasError } = useObjectStats<XenApiVm>(
  getStats,
  () => (canShowStats.value ? vm.value : undefined),
  granularity
)

const charts = useVmStatsCharts(vmStats, views)
</script>
