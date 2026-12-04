<template>
  <div v-if="poolGroups.length > 0" class="backup-job-form-scope-preview-list">
    <div v-for="group of poolGroups" :key="group.pool.id" class="group">
      <UiObjectLink :route="group.pool.route" :icon="group.pool.icon">
        {{ group.pool.label }}
      </UiObjectLink>
      <UiCollapsibleList class="items" tag="div" :total-items="group.items.length">
        <UiObjectLink v-for="item of group.items" :key="item.id" :route="item.route" :icon="item.icon">
          {{ item.label }}
        </UiObjectLink>
      </UiCollapsibleList>
    </div>
  </div>
  <UiCollapsibleList v-else tag="div" :total-items="items.length">
    <UiObjectLink v-for="item of items" :key="item.id" :route="item.route" :icon="item.icon">
      {{ item.label }}
    </UiObjectLink>
  </UiCollapsibleList>
</template>

<script lang="ts" setup>
import { type FrontXoPool, useXoPoolCollection } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import { toPoolQueryPreviewItem } from '@/modules/pool/utils/xo-pool-query-preview-item.util.ts'
import { safePushInMap } from '@/shared/utils/map.util.ts'
import type { QueryBuilderPreviewItem } from '@core/components/query-builder/VtsQueryBuilderPreview.vue'
import UiCollapsibleList from '@core/components/ui/collapsible-list/UiCollapsibleList.vue'
import UiObjectLink from '@core/components/ui/object-link/UiObjectLink.vue'
import { computed } from 'vue'

export type ScopePreviewItem = QueryBuilderPreviewItem & { poolId?: FrontXoPool['id'] }

const { items } = defineProps<{
  items: ScopePreviewItem[]
}>()

const { getPoolById } = useXoPoolCollection()

const poolGroups = computed(() => {
  const itemsByPoolId = new Map<FrontXoPool['id'], ScopePreviewItem[]>()

  for (const item of items) {
    if (item.poolId === undefined) {
      return []
    }

    safePushInMap(itemsByPoolId, item.poolId, item)
  }

  return Array.from(itemsByPoolId, ([poolId, poolItems]) => ({
    pool: toPoolQueryPreviewItem(poolId, getPoolById(poolId)?.name_label ?? poolId),
    items: poolItems,
  }))
})
</script>

<style lang="postcss" scoped>
.backup-job-form-scope-preview-list {
  display: flex;
  flex-direction: column;
  gap: 1.2rem;

  .group {
    display: flex;
    flex-direction: column;
    gap: 0.8rem;
  }

  .items {
    padding-inline-start: 2.4rem;
  }
}
</style>
