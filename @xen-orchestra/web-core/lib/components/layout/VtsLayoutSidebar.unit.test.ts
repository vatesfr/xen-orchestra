import VtsLayoutSidebar from '@core/components/layout/VtsLayoutSidebar.vue'
import { useRightSidebarStore } from '@core/packages/sidebar'
import { canFocusInput } from '@core-test/can-focus-input.ts'
import { createGlobalTestConfig } from '@core-test/create-global-test-config.ts'
import { mount } from '@vue/test-utils'
import { h, nextTick } from 'vue'

beforeEach(() => {
  localStorage.clear()
})

function mountSidebar({ isExpanded }: { isExpanded: boolean }) {
  localStorage.setItem('sidebar.right.expanded', String(isExpanded))

  return mount(VtsLayoutSidebar, {
    props: { side: 'right' },
    slots: { default: () => h('input') },
    global: createGlobalTestConfig(),
    attachTo: document.body,
  })
}

it('lets the focus into an expanded sidebar', () => {
  expect(canFocusInput(mountSidebar({ isExpanded: true }))).toBe(true)
})

it('keeps the focus out of a collapsed sidebar', () => {
  expect(canFocusInput(mountSidebar({ isExpanded: false }))).toBe(false)
})

it('lets the focus in once the sidebar expands', async () => {
  const wrapper = mountSidebar({ isExpanded: false })

  useRightSidebarStore().toggleExpand(true)
  await nextTick()

  expect(canFocusInput(wrapper)).toBe(true)
})
