import UiDrawer from '@core/components/ui/drawer/UiDrawer.vue'
import UiModal from '@core/components/ui/modal/UiModal.vue'
import { createGlobalTestConfig } from '@core-test/create-global-test-config.ts'
import { mount } from '@vue/test-utils'
import { h } from 'vue'

const slots = { content: () => h('input') }

function mountDrawer() {
  return mount(UiDrawer, { slots, global: createGlobalTestConfig() })
}

function mountModal() {
  return mount(UiModal, { props: { accent: 'info' }, slots, global: createGlobalTestConfig() })
}

describe.each([
  ['UiDrawer', mountDrawer],
  ['UiModal', mountModal],
])('useOverlayBackdrop in %s', (_name, mountOverlay) => {
  it('dismisses when the backdrop is clicked', async () => {
    const wrapper = mountOverlay()

    await wrapper.trigger('mousedown')
    await wrapper.trigger('click')

    expect(wrapper.emitted('dismiss')).toHaveLength(1)
  })

  it('stays open when the press started inside and is released on the backdrop', async () => {
    const wrapper = mountOverlay()

    await wrapper.get('input').trigger('mousedown')
    await wrapper.trigger('click')

    expect(wrapper.emitted('dismiss')).toBeUndefined()
  })

  it('stays open when its content is clicked', async () => {
    const wrapper = mountOverlay()

    await wrapper.get('input').trigger('mousedown')
    await wrapper.get('input').trigger('click')

    expect(wrapper.emitted('dismiss')).toBeUndefined()
  })
})
