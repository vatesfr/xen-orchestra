<template>
  <div class="quota-bars">
    <VtsProgressBar
      v-for="item in items"
      :key="item.id"
      :current="item.current"
      :total="item.total"
      :label="item.label"
      legend-type="value-with-total"
    />
  </div>
</template>

<script lang="ts" setup>
import type { QuotaUsage } from '@/stores/tenant.store.ts'
import type { Quota } from '@/shared/types.ts'
import VtsProgressBar from '@core/components/progress-bar/VtsProgressBar.vue'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { quota, usage } = defineProps<{ quota: Quota; usage: QuotaUsage }>()

const { t } = useI18n()

const items = computed(() =>
  (
    [
      { id: 'instances', label: t('dir:quota-instances'), current: usage.instances, total: quota.instances },
      { id: 'vcpus', label: t('dir:quota-vcpu'), current: usage.vcpus, total: quota.vcpus },
      { id: 'memory', label: `${t('dir:quota-memory')} (GiB)`, current: usage.memoryGiB, total: quota.memoryGiB },
      {
        id: 'storage',
        label: `${t('dir:quota-storage')} (GiB)`,
        current: Math.round(usage.storageGiB),
        total: quota.storageGiB,
      },
      { id: 'snapshots', label: t('dir:quota-snapshots'), current: usage.snapshots, total: quota.snapshots },
    ] as const
  ).filter((item): item is typeof item & { total: number } => item.total !== undefined)
)
</script>

<style lang="postcss" scoped>
.quota-bars {
  display: flex;
  flex-direction: column;
  gap: 1.6rem;
}
</style>
