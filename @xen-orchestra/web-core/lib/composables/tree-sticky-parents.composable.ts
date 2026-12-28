import type { FlatTreeNode } from '@core/packages/tree/types.ts'
import { type MaybeComputedElementRef, unrefElement, useScroll } from '@vueuse/core'
import { computed, type MaybeRefOrGetter, toValue, watch } from 'vue'

type TreeStickyParent = {
  item: FlatTreeNode
  offset: number
}

function haveSameParents(previous: TreeStickyParent[], next: TreeStickyParent[]) {
  return (
    previous.length === next.length &&
    previous.every(({ item, offset }, index) => item === next[index].item && offset === next[index].offset)
  )
}

export function useTreeStickyParents(
  scroller: MaybeComputedElementRef,
  items: MaybeRefOrGetter<FlatTreeNode[]>,
  { itemHeight, listOffset = 0 }: { itemHeight: number; listOffset?: number }
) {
  const { y } = useScroll(() => unrefElement(scroller))

  const scrollTop = computed(() => y.value - listOffset)

  function findStickyParent(level: number): TreeStickyParent | undefined {
    const currentItems = toValue(items)
    const stackBottom = scrollTop.value + level * itemHeight

    let index = Math.floor(stackBottom / itemHeight)

    while (currentItems[index]?.depth > level) {
      index--
    }

    let lastIndex = index

    while (currentItems[lastIndex + 1]?.depth > level) {
      lastIndex++
    }

    const hasVisibleChildren = currentItems[index]?.depth === level && lastIndex > index
    const isScrolledPast = index * itemHeight < stackBottom

    if (!hasVisibleChildren || !isScrolledPast) {
      return undefined
    }

    return {
      item: currentItems[index],
      offset: Math.min(level * itemHeight, lastIndex * itemHeight - scrollTop.value),
    }
  }

  const stickyParents = computed<TreeStickyParent[]>(previousParents => {
    const parents: TreeStickyParent[] = []

    let parent = findStickyParent(0)

    while (parent !== undefined) {
      parents.push(parent)
      parent = findStickyParent(parents.length)
    }

    return previousParents !== undefined && haveSameParents(previousParents, parents) ? previousParents : parents
  })

  const collapsedIds = computed(() => toValue(items)[0]?.node.context.collapsedIds)

  watch(
    [stickyParents, collapsedIds],
    ([, currentCollapsedIds], [previousParents, previousCollapsedIds]) => {
      if (currentCollapsedIds !== previousCollapsedIds) {
        return
      }

      const collapsedParent = previousParents.find(({ item }) => item.node.isBranch && item.node.isCollapsed)

      if (collapsedParent === undefined) {
        return
      }

      const { id, depth } = collapsedParent.item
      const index = toValue(items).findIndex(item => item.id === id)

      if (index !== -1) {
        y.value = listOffset + (index - depth) * itemHeight
      }
    },
    { flush: 'post' }
  )

  return stickyParents
}
