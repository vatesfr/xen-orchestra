<template>
  <div class="stats">
    <VtsStatsToolbar v-model:granularity="granularity" v-model:show-totals="showTotals" />
    <PoolStatsCharts :key="granularity" :granularity :show-totals />
  </div>
</template>

<script lang="ts" setup>
import PoolStatsCharts from '@/components/pool/PoolStatsCharts.vue'
import { usePageTitleStore } from '@/stores/page-title.store.ts'
import VtsStatsToolbar from '@core/components/stats-toolbar/VtsStatsToolbar.vue'
import type { XapiStatsGranularity } from '@vates/types/common'
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'

usePageTitleStore().setTitle(useI18n().t('stats'))

const granularity = ref<XapiStatsGranularity>('seconds')

const showTotals = ref(false)
</script>

<style lang="postcss" scoped>
.stats {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 0.8rem;
  min-height: 0;
  padding: 0.8rem;
  overflow-y: auto;
}
</style>
