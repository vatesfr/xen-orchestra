<template>
  <div class="stats">
    <VtsStateHero v-if="vm === undefined" format="page" type="not-found" size="large">
      {{ t('object-not-found', { id: route.params.uuid }) }}
    </VtsStateHero>
    <VtsStateHero v-else-if="!isVmActive" format="page" type="offline" size="large" horizontal>
      <span>{{ t('all-quiet-launchpad') }}</span>
      <span class="title typo-h1">{{ t('vm-shutdown') }}</span>
      <div class="description typo-body-bold">
        <span>{{ t('vm-off') }}</span>
        <span>{{ t('start-vm') }}</span>
      </div>
    </VtsStateHero>
    <template v-else>
      <VtsStatsToolbar v-model:granularity="granularity" v-model:show-totals="showTotals" />
      <VmStatsCharts :key="`${vm.uuid}-${granularity}`" :vm :granularity :show-totals />
    </template>
  </div>
</template>

<script lang="ts" setup>
import VmStatsCharts from '@/components/vm/VmStatsCharts.vue'
import { ACTIVE_STATES } from '@/libs/utils.ts'
import type { XenApiVm } from '@/libs/xen-api/xen-api.types.ts'
import { usePageTitleStore } from '@/stores/page-title.store.ts'
import { useVmStore } from '@/stores/xen-api/vm.store.ts'
import VtsStateHero from '@core/components/state-hero/VtsStateHero.vue'
import VtsStatsToolbar from '@core/components/stats-toolbar/VtsStatsToolbar.vue'
import type { XapiStatsGranularity } from '@vates/types/common'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'

const { t } = useI18n()

usePageTitleStore().setTitle(t('stats'))

const route = useRoute<'/vm/[uuid]/stats'>()

const { getByUuid } = useVmStore().subscribe()

const vm = computed(() => getByUuid(route.params.uuid as XenApiVm['uuid']))

// A paused VM is still on its host, which keeps recording its stats
const isVmActive = computed(() => vm.value !== undefined && ACTIVE_STATES.has(vm.value.power_state))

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

  .title {
    color: var(--color-neutral-txt-primary);
  }

  .description {
    display: flex;
    flex-direction: column;
    gap: 1.4rem;
    color: var(--color-neutral-txt-secondary);
  }
}
</style>
