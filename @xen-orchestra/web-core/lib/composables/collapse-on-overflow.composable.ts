import { type MaybeElementRef, unrefElement, useResizeObserver } from '@vueuse/core'
import { type MaybeRefOrGetter, nextTick, ref, toValue, watch } from 'vue'

export function useCollapseOnOverflow(
  container: MaybeElementRef,
  content: MaybeElementRef,
  maxCollapsedCount: MaybeRefOrGetter<number>,
  { followContentWidth = false }: { followContentWidth?: boolean } = {}
) {
  const collapsedCount = ref(0)

  const requiredWidths: number[] = []

  const collapsedContentWidths: number[] = []

  function getContentWidth() {
    return unrefElement(content)?.scrollWidth ?? 0
  }

  function update() {
    const element = unrefElement(container)

    if (element === null || element === undefined) {
      return
    }

    if (element.scrollWidth > element.clientWidth) {
      if (collapsedCount.value < toValue(maxCollapsedCount)) {
        requiredWidths[collapsedCount.value] = element.scrollWidth
        collapsedCount.value++
      }

      return
    }

    if (collapsedCount.value === 0) {
      return
    }

    const index = collapsedCount.value - 1

    const contentWidthChange = followContentWidth ? getContentWidth() - collapsedContentWidths[index] : 0

    if (element.clientWidth >= requiredWidths[index] + contentWidthChange) {
      collapsedCount.value--
    }
  }

  function reset() {
    requiredWidths.length = 0
    collapsedContentWidths.length = 0
    collapsedCount.value = 0
    nextTick(() => update())
  }

  useResizeObserver([container, content], () => update())

  watch(
    collapsedCount,
    (count, previousCount) => {
      if (followContentWidth && count > previousCount) {
        collapsedContentWidths[count - 1] = getContentWidth()
      }

      update()
    },
    { flush: 'post' }
  )

  watch(
    () => toValue(maxCollapsedCount),
    max => {
      if (collapsedCount.value > max) {
        collapsedCount.value = max
      }
    }
  )

  return { collapsedCount, reset }
}
