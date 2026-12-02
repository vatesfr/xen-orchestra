import VtsOverlayButton from '@core/components/overlay/VtsOverlayButton.vue'
import type { ButtonAccent } from '@core/components/ui/button/UiButton.vue'
import UiButton from '@core/components/ui/button/UiButton.vue'
import type { ModalAccent } from '@core/components/ui/modal/UiModal.vue'
import { IK_OVERLAY_ACCENT } from '@core/utils/injection-keys.util.ts'
import { createGlobalTestConfig } from '@core-test/create-global-test-config.ts'
import { mount } from '@vue/test-utils'
import { computed } from 'vue'

function mountOverlayButton({ accent, overlayAccent }: { accent?: ButtonAccent; overlayAccent?: ModalAccent } = {}) {
  return mount(VtsOverlayButton, {
    props: { variant: 'primary', accent },
    global: createGlobalTestConfig({
      provide: overlayAccent === undefined ? {} : { [IK_OVERLAY_ACCENT]: computed(() => overlayAccent) },
    }),
  })
}

function findButtonAccent(wrapper: ReturnType<typeof mountOverlayButton>) {
  return wrapper.getComponent(UiButton).props('accent')
}

it('takes the brand accent outside of an overlay', () => {
  expect(findButtonAccent(mountOverlayButton())).toBe('brand')
})

it('takes the accent of its overlay', () => {
  expect(findButtonAccent(mountOverlayButton({ overlayAccent: 'danger' }))).toBe('danger')
})

it('takes its own accent over the one of its overlay', () => {
  expect(findButtonAccent(mountOverlayButton({ accent: 'warning', overlayAccent: 'danger' }))).toBe('warning')
})
