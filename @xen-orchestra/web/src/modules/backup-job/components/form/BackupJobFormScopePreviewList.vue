<template>
  <div v-if="poolGroups.length > 0" class="backup-job-form-scope-preview-list">
    <div v-for="group of poolGroups" :key="group.pool.id" class="group">
      <span class="pool typo-body-regular-small">
        <VtsIcon :name="group.pool.icon" size="medium" />
        {{ group.pool.label }}
      </span>
      <UiCollapsibleList class="items" tag="div" :total-items="group.items.length">
        <span v-for="item of group.items" :key="item.id" class="item">
          <UiObjectLink :route="item.route" :icon="item.icon">
            {{ item.label }}
          </UiObjectLink>
          <UiOverridden v-if="addedIdSet.has(item.id)">{{ t('added') }}</UiOverridden>
        </span>
      </UiCollapsibleList>
    </div>
  </div>
  <UiCollapsibleList v-else tag="div" :total-items="items.length">
    <span v-for="item of items" :key="item.id" class="item">
      <UiObjectLink :route="item.route" :icon="item.icon">
        {{ item.label }}
      </UiObjectLink>
      <UiOverridden v-if="addedIdSet.has(item.id)">{{ t('added') }}</UiOverridden>
    </span>
  </UiCollapsibleList>
</template>

<script lang="ts" setup>
import { type FrontXoPool, useXoPoolCollection } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import { toPoolQueryPreviewItem } from '@/modules/pool/utils/xo-pool-query-preview-item.util.ts'
import { safePushInMap } from '@/shared/utils/map.util.ts'
import type { QueryBuilderPreviewItem } from '@core/components/query-builder/VtsQueryBuilderPreview.vue'
import VtsIcon from '@core/components/icon/VtsIcon.vue'
import UiCollapsibleList from '@core/components/ui/collapsible-list/UiCollapsibleList.vue'
import UiObjectLink from '@core/components/ui/object-link/UiObjectLink.vue'
import UiOverridden from '@core/components/ui/overridden/UiOverridden.vue'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

export type ScopePreviewItem = QueryBuilderPreviewItem & { poolId?: FrontXoPool['id'] }

const { items, addedIds } = defineProps<{
  items: ScopePreviewItem[]
  addedIds?: string[]
}>()

const { t } = useI18n()

const { getPoolById } = useXoPoolCollection()

const addedIdSet = computed(() => new Set(addedIds))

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

  .pool {
    display: flex;
    align-items: center;
    gap: 1rem;
    color: var(--color-neutral-txt-primary);
  }

  .items {
    padding-inline-start: 2.4rem;
  }
}

.item {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.8rem 1.6rem;
}
</style>
