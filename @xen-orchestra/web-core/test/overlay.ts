import { IK_OVERLAY_KEY } from '@core/packages/overlay/injection-keys.ts'
import { useOverlayStore } from '@core/packages/overlay/use-overlay-store.ts'
import { computed } from 'vue'

// Registers an overlay of that key in the store of the last mounted wrapper, on top of the overlays already open
export function registerOverlay(key = Symbol('overlay')) {
  useOverlayStore().register({
    key,
    component: { render: () => null },
    props: {},
    status: 'idle',
    lastTrigger: undefined,
    returnFocusTarget: null,
    abort: () => {},
  })
}

// What the overlay of that key provides to its content, for the `provide` of `createGlobalTestConfig`; nothing without a
// key, as for content of the page
export function provideOverlayKey(key: symbol | undefined) {
  return key === undefined ? {} : { [IK_OVERLAY_KEY]: computed(() => key) }
}
