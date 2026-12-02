import { useOverlayStore } from '@core/packages/overlay/use-overlay-store.ts'

// An open modal, as the overlay store lists it: a component closing on Escape leaves the key to it
export function registerModal() {
  useOverlayStore().register({
    key: Symbol('modal'),
    component: { render: () => null },
    props: {},
    status: 'idle',
    lastTrigger: undefined,
    returnFocusTarget: null,
    abort: () => {},
  })
}
