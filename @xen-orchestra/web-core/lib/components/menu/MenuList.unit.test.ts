import MenuList from '@core/components/menu/MenuList.vue'
import { createGlobalTestConfig } from '@core-test/create-global-test-config.ts'
import { provideOverlayKey, registerOverlay } from '@core-test/overlay.ts'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'

function mountMenuList(overlayKey?: symbol) {
  return mount(MenuList, {
    global: createGlobalTestConfig({ provide: provideOverlayKey(overlayKey) }),
    slots: { default: 'Item' },
  })
}

function isRaisedAboveOverlays(wrapper: ReturnType<typeof mountMenuList>) {
  return wrapper.get('.menu-list').classes('in-current-overlay')
}

it('rises above the topmost overlay when opened from it', async () => {
  const overlayKey = Symbol('overlay')
  const wrapper = mountMenuList(overlayKey)

  registerOverlay(overlayKey)
  await nextTick()

  expect(isRaisedAboveOverlays(wrapper)).toBe(true)
})

it('stays under an overlay opened over the page it belongs to', async () => {
  const wrapper = mountMenuList()

  registerOverlay()
  await nextTick()

  expect(isRaisedAboveOverlays(wrapper)).toBe(false)
})
