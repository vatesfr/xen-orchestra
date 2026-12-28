<template>
  <RecycleScroller
    v-if="items.length > 0"
    ref="scroller"
    :items
    :item-size="TREE_ITEM_SMALL_HEIGHT"
    :buffer="600"
    key-field="id"
    list-tag="ul"
    item-tag="li"
    class="site-tree-list"
  >
    <template #before>
      <SiteTreeStickyParents :items :scroller="scroller?.el" :list-offset="LIST_PADDING" />
    </template>
    <template #default="{ item, active }">
      <TreeNodeRow
        :node="item.node"
        :depth="item.depth"
        :removed="item.isRemoved"
        :data-row-id="active ? item.node.dataId : undefined"
        :style="{ '--parents-height': `${item.depth * TREE_ITEM_SMALL_HEIGHT}px` }"
        class="row"
      />
    </template>
  </RecycleScroller>
</template>

<script lang="ts" setup>
import SiteTreeStickyParents from '@/modules/treeview/components/SiteTreeStickyParents.vue'
import TreeNodeRow from '@/modules/treeview/components/TreeNodeRow.vue'
import { useTreeFocus } from '@core/composables/tree-focus.composable.ts'
import { type FlatTreeNode, TREE_ITEM_SMALL_HEIGHT } from '@core/packages/tree/types.ts'
import { IK_TREE_ITEM_LABEL_SIZE } from '@core/utils/injection-keys.util.ts'
import { provide, useTemplateRef } from 'vue'
import { RecycleScroller, type RecycleScrollerInstance } from 'vue-virtual-scroller'

defineProps<{
  items: FlatTreeNode[]
}>()

const LIST_PADDING = 4

const padding = `${LIST_PADDING}px`

provide(IK_TREE_ITEM_LABEL_SIZE, 'small')

const scroller = useTemplateRef<RecycleScrollerInstance>('scroller')

useTreeFocus(() => scroller.value?.el)

defineExpose({
  scrollToItem: (index: number) => scroller.value?.scrollToItem(index, { smooth: true, align: 'center' }),
})
</script>

<style lang="postcss" scoped>
.site-tree-list {
  background-color: var(--color-neutral-background-primary);
  padding-block-end: v-bind(padding);
  height: 100%;
  overflow-y: auto;

  .row :deep(:is(a, button)) {
    scroll-margin-block-start: var(--parents-height);
  }
}
</style>
