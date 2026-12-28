import {
  type MaybeComputedElementRef,
  unrefElement,
  useEventListener,
  useMutationObserver,
  useTimeoutFn,
} from '@vueuse/core'
import { computed } from 'vue'

type FocusedControl = {
  rowId: string
  indexFromEnd: number
}

function getControls(row: Element) {
  return Array.from(row.querySelectorAll<HTMLElement>('a, button'))
}

export function useTreeFocus(target: MaybeComputedElementRef) {
  const element = computed(() => unrefElement(target))

  let focusedControl: FocusedControl | undefined

  function findFocusedControl(): FocusedControl | undefined {
    const row = document.activeElement?.closest<HTMLElement>('[data-row-id]')

    if (row?.dataset.rowId === undefined || !element.value?.contains(row)) {
      return undefined
    }

    const controls = getControls(row)
    const index = controls.findIndex(control => control === document.activeElement)

    if (index === -1) {
      return undefined
    }

    return {
      rowId: row.dataset.rowId,
      indexFromEnd: index - controls.length,
    }
  }

  function rememberFocusedControl() {
    focusedControl = findFocusedControl()
  }

  function restoreFocus() {
    const isFocusElsewhere =
      document.activeElement !== document.body && !element.value?.contains(document.activeElement)

    if (isFocusElsewhere) {
      focusedControl = undefined
    }

    if (focusedControl === undefined || findFocusedControl()?.rowId === focusedControl.rowId) {
      return
    }

    const row = element.value?.querySelector(`[data-row-id="${CSS.escape(focusedControl.rowId)}"]`)

    if (!row) {
      focusedControl = undefined
      return
    }

    const controls = getControls(row)
    const control = controls.at(focusedControl.indexFromEnd) ?? controls[0]

    control?.focus({ preventScroll: true })
  }

  const { start: rememberFocusedControlLater } = useTimeoutFn(rememberFocusedControl, 0, { immediate: false })

  useEventListener(element, 'focusin', rememberFocusedControl)

  useEventListener(element, 'focusout', () => rememberFocusedControlLater())

  useMutationObserver(element, restoreFocus, {
    attributeFilter: ['data-row-id'],
    childList: true,
    subtree: true,
  })
}
