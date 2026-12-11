import { useEventListener } from '@vueuse/core'
import { type MaybeRefOrGetter, toValue } from 'vue'

export function usePreventUnload(shouldPrevent: MaybeRefOrGetter<boolean>) {
  useEventListener(window, 'beforeunload', (event: BeforeUnloadEvent) => {
    if (toValue(shouldPrevent)) {
      event.preventDefault()
    }
  })
}
