import { useEventListener } from '@vueuse/core'
import { type MaybeRefOrGetter, toValue } from 'vue'

export function usePreventUnload(shouldPrevent: MaybeRefOrGetter<boolean>) {
  // Listens only while asked to: an app-wide store or a long-lived form would otherwise keep a needless global listener
  useEventListener(
    () => (toValue(shouldPrevent) ? window : undefined),
    'beforeunload',
    (event: Event) => event.preventDefault()
  )
}
