<template>
  <div ref="container" aria-hidden="true" class="site-tree-sticky-parents" @focusin="removeFocus()">
    <div
      v-for="({ item, offset }, index) in stickyParents"
      :key="item.id"
      :style="{ top: `${offset}px`, zIndex: stickyParents.length - index }"
      class="sticky-parent"
    >
      <TreeNodeRow :node="item.node" :depth="item.depth" :removed="item.isRemoved" />
    </div>
  </div>
</template>

<script lang="ts" setup>
import TreeNodeRow from '@/modules/treeview/components/TreeNodeRow.vue'
import { useTreeStickyParents } from '@core/composables/tree-sticky-parents.composable.ts'
import { type FlatTreeNode, TREE_ITEM_SMALL_HEIGHT } from '@core/packages/tree/types.ts'
import { useMutationObserver } from '@vueuse/core'
import { computed, useTemplateRef } from 'vue'

const { items, scroller, listOffset } = defineProps<{
  items: FlatTreeNode[]
  scroller: HTMLElement | undefined
  listOffset: number
}>()

const height = computed(() => `${listOffset}px`)

const stickyParents = useTreeStickyParents(
  () => scroller,
  () => items,
  { itemHeight: TREE_ITEM_SMALL_HEIGHT, listOffset }
)

const container = useTemplateRef('container')

function preventTabNavigation() {
  container.value?.querySelectorAll<HTMLElement>('a, button').forEach(control => {
    control.tabIndex = -1
  })
}

function removeFocus() {
  if (document.activeElement instanceof HTMLElement) {
    document.activeElement.blur()
  }
}

useMutationObserver(container, preventTabNavigation, { childList: true, subtree: true })
</script>

<style lang="postcss" scoped>
.site-tree-sticky-parents {
  position: sticky;
  top: 0;
  height: v-bind(height);
  z-index: 1;

  .sticky-parent {
    position: absolute;
    inset-inline: 0;

    &:last-child {
      border-block-end: 0.1rem solid var(--color-neutral-border);
    }
  }
}

:global(.site-tree-list > :has(> .site-tree-sticky-parents)) {
  display: contents;
}
</style>
