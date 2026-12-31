import { type MaybeElementRef, unrefElement, useEventListener, useMutationObserver, watchImmediate } from '@vueuse/core'
import { computed, ref } from 'vue'

const OPEN_MENU_TRIGGER_SELECTOR = '[aria-haspopup][aria-expanded="true"]'

export function useTreeFreeze(target: MaybeElementRef) {
  const element = computed(() => {
    const targetElement = unrefElement(target)

    return targetElement instanceof HTMLElement ? targetElement : undefined
  })

  const isHovered = ref(false)

  const hasOpenMenu = ref(false)

  function updateHasOpenMenu() {
    hasOpenMenu.value = !!element.value?.querySelector(OPEN_MENU_TRIGGER_SELECTOR)
  }

  watchImmediate(element, () => {
    isHovered.value = element.value?.matches(':hover') ?? false
    updateHasOpenMenu()
  })

  useEventListener(element, 'pointerenter', () => (isHovered.value = true))

  useEventListener(element, 'pointerleave', () => (isHovered.value = false))

  useMutationObserver(element, updateHasOpenMenu, {
    attributeFilter: ['aria-expanded'],
    childList: true,
    subtree: true,
  })

  return computed(() => isHovered.value || hasOpenMenu.value)
}
