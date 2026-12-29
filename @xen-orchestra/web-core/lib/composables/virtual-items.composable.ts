import type { CollectionItemId } from '@core/packages/collection'
import { toComputed } from '@core/utils/to-computed.util.ts'
import { clamp, type MaybeElementRef, unrefElement, useElementBounding, useWindowSize } from '@vueuse/core'
import { sortedIndex, sortedLastIndex, sum } from 'lodash-es'
import { computed, type MaybeRefOrGetter, shallowRef, watch } from 'vue'

const VIRTUALIZATION_THRESHOLD = 48

const UNMEASURED_ITEM_COUNT = 24

const OVERSCAN_ITEM_COUNT = 10

type ItemLayout = {
  offsets: number[]
  estimatedHeight: number
}

function getMedian(values: number[]) {
  const sortedValues = [...values].sort((a, b) => a - b)

  return sortedValues[Math.floor(sortedValues.length / 2)]
}

function getIndexOfItemAt(position: number, { offsets, estimatedHeight }: ItemLayout) {
  const itemCount = offsets.length - 1

  if (position < 0) {
    return Math.floor(position / estimatedHeight)
  }

  if (position >= offsets[itemCount]) {
    return itemCount + Math.floor((position - offsets[itemCount]) / estimatedHeight)
  }

  return sortedLastIndex(offsets, position) - 1
}

function getCountOfItemsBefore(position: number, { offsets, estimatedHeight }: ItemLayout) {
  const itemCount = offsets.length - 1

  if (position <= 0) {
    return Math.ceil(position / estimatedHeight)
  }

  if (position > offsets[itemCount]) {
    return itemCount + Math.ceil((position - offsets[itemCount]) / estimatedHeight)
  }

  return sortedIndex(offsets, position)
}

export function useVirtualItems(
  container: MaybeElementRef,
  rawItemIds: MaybeRefOrGetter<CollectionItemId[]>,
  { enabled = true }: { enabled?: boolean } = {}
) {
  const itemIds = toComputed(rawItemIds)

  function getItemElements() {
    return Array.from(unrefElement(container)?.children ?? []).filter(element => !element.hasAttribute('aria-hidden'))
  }

  if (!enabled) {
    return {
      isVirtualized: computed(() => false),
      startIndex: computed(() => 0),
      endIndex: computed(() => itemIds.value.length),
      topSpacerHeight: computed(() => 0),
      bottomSpacerHeight: computed(() => 0),
      getItemElements,
    }
  }

  const isVirtualized = computed(() => itemIds.value.length > VIRTUALIZATION_THRESHOLD)

  const { top: containerTop, height: containerHeight } = useElementBounding(() =>
    isVirtualized.value ? unrefElement(container) : undefined
  )

  const { height: viewportHeight } = useWindowSize()

  const itemHeights = shallowRef(new Map<CollectionItemId, number>())

  const estimatedItemHeight = shallowRef<number>()

  const itemLayout = computed((): ItemLayout | undefined => {
    const estimatedHeight = estimatedItemHeight.value

    if (estimatedHeight === undefined) {
      return undefined
    }

    const offsets = [0]

    itemIds.value.forEach((id, index) => offsets.push(offsets[index] + (itemHeights.value.get(id) ?? estimatedHeight)))

    return { offsets, estimatedHeight }
  })

  const startIndex = computed(() => {
    if (!isVirtualized.value || itemLayout.value === undefined) {
      return 0
    }

    const firstVisibleIndex = getIndexOfItemAt(-containerTop.value, itemLayout.value)

    return clamp(firstVisibleIndex - OVERSCAN_ITEM_COUNT, 0, itemIds.value.length)
  })

  const endIndex = computed(() => {
    const itemCount = itemIds.value.length

    if (!isVirtualized.value) {
      return itemCount
    }

    if (itemLayout.value === undefined) {
      return UNMEASURED_ITEM_COUNT
    }

    const visibleItemCount = getCountOfItemsBefore(viewportHeight.value - containerTop.value, itemLayout.value)

    return clamp(visibleItemCount + OVERSCAN_ITEM_COUNT, 0, itemCount)
  })

  const topSpacerHeight = computed(() => itemLayout.value?.offsets[startIndex.value] ?? 0)

  const bottomSpacerHeight = computed(() =>
    itemLayout.value === undefined
      ? 0
      : itemLayout.value.offsets[itemIds.value.length] - itemLayout.value.offsets[endIndex.value]
  )

  function getRenderedItemHeights(renderedItemCount: number) {
    const elementHeights = getItemElements().map(element => element.getBoundingClientRect().height)

    if (elementHeights.length === renderedItemCount) {
      return elementHeights
    }

    const averageHeight = sum(elementHeights) / renderedItemCount

    return Array.from({ length: renderedItemCount }, () => averageHeight)
  }

  function measureItemHeights() {
    const heights = new Map(itemHeights.value)

    const renderedItemIds = itemIds.value.slice(startIndex.value, endIndex.value)

    const renderedItemHeights = getRenderedItemHeights(renderedItemIds.length)

    let hasChanged = false

    renderedItemIds.forEach((id, index) => {
      const height = renderedItemHeights[index]

      if (height > 0 && heights.get(id) !== height) {
        heights.set(id, height)
        hasChanged = true
      }
    })

    if (hasChanged) {
      estimatedItemHeight.value ??= getMedian(Array.from(heights.values()))
      itemHeights.value = heights
    }
  }

  watch(containerHeight, measureItemHeights, { flush: 'post' })

  return { isVirtualized, startIndex, endIndex, topSpacerHeight, bottomSpacerHeight, getItemElements }
}
