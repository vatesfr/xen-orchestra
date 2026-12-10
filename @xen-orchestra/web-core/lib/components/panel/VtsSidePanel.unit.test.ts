import VtsSidePanel from '@core/components/panel/VtsSidePanel.vue'
import { canFocusInput } from '@core-test/can-focus-input.ts'
import { createGlobalTestConfig } from '@core-test/create-global-test-config.ts'
import { mount } from '@vue/test-utils'
import { h } from 'vue'

beforeEach(() => {
  localStorage.clear()
})

function mountPanel({ hasSelection }: { hasSelection: boolean }) {
  localStorage.setItem('panel.locked', 'false')

  return mount(VtsSidePanel, {
    props: { hasSelection, persistent: true },
    slots: { default: () => h('input') },
    global: createGlobalTestConfig(),
    attachTo: document.body,
  })
}

it('lets the focus into a panel that a selection expands', () => {
  expect(canFocusInput(mountPanel({ hasSelection: true }))).toBe(true)
})

it('keeps the focus out of a collapsed panel', () => {
  expect(canFocusInput(mountPanel({ hasSelection: false }))).toBe(false)
})

it('lets the focus in once a selection expands the panel', async () => {
  const wrapper = mountPanel({ hasSelection: false })

  await wrapper.setProps({ hasSelection: true })

  expect(canFocusInput(wrapper)).toBe(true)
})
