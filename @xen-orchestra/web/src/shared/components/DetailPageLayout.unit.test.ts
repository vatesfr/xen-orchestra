import DetailPageLayout from '@/shared/components/DetailPageLayout.vue'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import VtsContentSidePanel from '@core/components/layout/VtsContentSidePanel.vue'
import { mount } from '@vue/test-utils'

const SLOTS = {
  default: '<p class="page">Page</p>',
  menu: '<a class="menu-entry">Entry</a>',
}

function mountLayout(slots: Record<string, string>) {
  return mount(DetailPageLayout, { slots, global: createGlobalTestConfig() })
}

it('renders the menu and the page', () => {
  const wrapper = mountLayout(SLOTS)

  expect(wrapper.find('.menu .menu-entry').exists()).toBe(true)
  expect(wrapper.find('.content .page').exists()).toBe(true)
})

it('has no side panel column without panel', () => {
  const wrapper = mountLayout(SLOTS)

  expect(wrapper.findComponent(VtsContentSidePanel).exists()).toBe(false)
})

it('renders the panel beside the page, not inside its content', () => {
  const wrapper = mountLayout({ ...SLOTS, panel: '<aside class="side-panel">Panel</aside>' })
  const contentSidePanel = wrapper.getComponent(VtsContentSidePanel)

  expect(contentSidePanel.find('.vts-content-side-panel > .side-panel').exists()).toBe(true)
  expect(contentSidePanel.find('.vts-content-side-panel > .content .side-panel').exists()).toBe(false)
  expect(contentSidePanel.find('.vts-content-side-panel > .content .page').exists()).toBe(true)
})
